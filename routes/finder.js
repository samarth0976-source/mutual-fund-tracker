import express from 'express';
import mongoose from 'mongoose';
import { NEEDS, SHARE_HORIZONS } from '../lib/finder.js';
import { checkPlan } from '../lib/plans.js';

const MAX_PLANS = 100;
const MIN_AMOUNT = 500;
const MAX_AMOUNT = 1e9;
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export const createFinderRoutes = ({ finder, market, TradePlan, authenticate }) => {
    const router = express.Router();

    /** What someone said they need. Null if something is missing or made up. */
    const readNeeds = ({ horizon, fall, aim, amount, mode, shares }) => {
        const needs = { horizon, fall: Number(fall), aim, amount: Number(amount), mode: mode === 'sip' ? 'sip' : 'once', shares: shares === '1' };
        return NEEDS.horizon.includes(horizon) && NEEDS.fall.includes(needs.fall) && NEEDS.aim.includes(aim) && needs.amount >= MIN_AMOUNT && needs.amount <= MAX_AMOUNT ? needs : null;
    };

    // Visitors get a plan too. Someone who is signed in gets one that fits what they own.
    router.get('/finder/plan', (req, res, next) => (req.headers.authorization ? authenticate(req, res, next) : next()), async (req, res) => {
        const needs = readNeeds(req.query);
        if (!needs) return res.status(400).json({ error: `Answer the questions, and enter an amount of ₹${MIN_AMOUNT} or more` });
        if (needs.aim === 'tax' && !['medium', 'long'].includes(needs.horizon)) return res.status(400).json({ error: 'Tax-saving funds are locked for three years, so choose a longer time' });
        res.json(await finder.makePlan(needs, req.query.portfolio === '0' ? null : req.user?.id));
    });

    router.get('/finder/holdings', authenticate, async (req, res) => res.json(await finder.reviewHoldings(req.user.id)));

    router.get('/finder/shares', async (req, res) => {
        if (!SHARE_HORIZONS.includes(req.query.horizon)) return res.status(400).json({ error: 'Choose how long' });
        res.json(await finder.findShares(req.query.horizon));
    });
    router.get('/finder/share', async (req, res) => {
        const rating = await finder.findShare(String(req.query.symbol || ''));
        if (!rating) return res.status(404).json({ error: 'This share is not rated' });
        res.json(rating);
    });

    router.get('/finder/funds', async (req, res) => res.json(await finder.findFunds()));
    router.get('/finder/fund', async (req, res) => {
        const rank = await finder.findFund(String(req.query.code || ''));
        if (!rank) return res.status(404).json({ error: 'This fund is not ranked' });
        res.json(rank);
    });

    router.get('/finder/ipos', async (req, res) => res.json(await finder.findIpos()));
    router.get('/finder/record', async (req, res) => res.json(await finder.getRecord()));

    /** A share or ETF by its exact symbol, with daily prices. Null if there are none. */
    const loadCandles = async (symbol) => {
        const security = typeof symbol === 'string' && symbol ? await market.findSecurity(symbol.slice(0, 50)) : null;
        if (!security || security.symbol !== symbol) return null;
        const { candles, splits } = await market.getCandles(security);
        return candles.length ? { security, candles, splits } : null;
    };

    // Daily [seconds, open, high, low, close], to try targets and stop-losses on
    router.get('/market/candles', async (req, res) => {
        const found = await loadCandles(req.query.symbol);
        if (!found) return res.status(404).json({ error: 'Daily prices are not available for this' });
        const round = (value) => Math.round(value * 100) / 100;
        res.json({ price: found.security.price, candles: found.candles.map(([time, ...prices]) => [time, ...prices.map(round)]) });
    });

    // ===== Price plans =====

    const needsDatabase = (req, res, next) => (TradePlan ? next() : res.status(503).json({ error: 'Price plans need a MongoDB database' }));
    router.use('/plans', needsDatabase, authenticate);

    router.get('/plans', async (req, res) => {
        const plans = await TradePlan.find({ userId: String(req.user.id) }).sort({ createdAt: -1 }).lean();
        res.json({
            plans: await Promise.all(plans.map(async ({ _id, type, symbol, name, date, price, target, stop }) => {
                const found = await loadCandles(symbol).catch(() => null);
                return {
                    id: String(_id), type, symbol, name, date, price, target, stop,
                    ...(found ? { current: found.security.price, ...checkPlan({ date, target, stop }, found) } : { current: null, status: 'unknown' })
                };
            }))
        });
    });

    router.post('/plans', async (req, res) => {
        const { symbol, price, target, stop } = req.body || {};
        const numbers = [price, target, stop];
        if (!numbers.every(value => typeof value === 'number' && value > 0 && value < 1e8) || !(stop < price && price < target)) {
            return res.status(400).json({ error: 'The target must be above the price, and the stop-loss below it' });
        }
        const found = await loadCandles(symbol);
        if (!found) return res.status(400).json({ error: 'That share could not be found' });
        const userId = String(req.user.id);
        if (await TradePlan.countDocuments({ userId }) >= MAX_PLANS) return res.status(400).json({ error: `You can save up to ${MAX_PLANS} plans` });
        const { security } = found;
        const plan = await TradePlan.create({ userId, type: security.type, symbol, name: security.name, date: today(), price, target, stop });
        res.status(201).json({ id: plan.id });
    });

    router.delete('/plans/:id', async (req, res) => {
        const { deletedCount } = mongoose.isValidObjectId(req.params.id)
            ? await TradePlan.deleteOne({ _id: req.params.id, userId: String(req.user.id) }) : { deletedCount: 0 };
        if (!deletedCount) return res.status(404).json({ error: 'Plan not found' });
        res.json({ success: true });
    });

    return router;
};
