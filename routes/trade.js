import express from 'express';
import { keyOf, makeOrder, readAccount, START_MONEY, valueAccount, whyNot } from '../lib/desk.js';
import { fillPrice } from '../lib/options.js';

const MAX_LOTS = 50;
const MAX_ORDERS = 5000;
const FRESH = 5 * 60; // Seconds

/**
 * NIFTY candles, forecasts and options for everyone, and live practice with play money.
 * `mayTrade(user)` decides who may practise with live prices.
 */
export const createTradeRoutes = ({ nifty, PaperOrder, authenticate, mayTrade }) => {
    const router = express.Router();

    router.get('/nifty/days', async (req, res) => res.json(await nifty.getDays()));
    router.get('/nifty/day/:date', async (req, res) => {
        const day = await nifty.getDay(req.params.date);
        if (!day) return res.status(404).json({ error: 'There is no trading day on that date' });
        res.json(day);
    });
    router.get('/nifty/live', async (req, res) => res.json(await nifty.getLive()));
    router.get('/nifty/record', async (req, res) => res.json(await nifty.getRecord()));
    router.get('/nifty/chain', async (req, res) => {
        const chain = await nifty.getChain(req.query.expiry ? String(req.query.expiry) : null);
        if (!chain) return res.status(404).json({ error: 'There are no options for that date' });
        res.json(chain);
    });

    // ===== Live practice =====

    router.use('/paper', authenticate, async (req, res, next) => {
        if (!PaperOrder) return res.status(503).json({ error: 'Live practice needs a MongoDB database' });
        if (!await mayTrade(req.user)) return res.status(403).json({ error: 'Live practice is not open to this account' });
        next();
    });

    const readOrders = (userId) => PaperOrder.find({ userId: String(userId) }).sort({ createdAt: 1, _id: 1 }).lean();

    /** Closes what has expired, at what it was worth in the last half hour of that day */
    const settle = async (userId, orders) => {
        const added = [];
        for (const position of readAccount(orders).open) {
            const close = position.expiry && await nifty.getSettlement(position.expiry);
            if (!close) continue;
            const price = Math.max(0, position.kind === 'CE' ? close - position.strike : position.strike - close);
            const { contract } = orders.find(order => keyOf(order) === position.key);
            const { kind, strike, expiry, units } = position;
            added.push({ userId: String(userId), contract, kind, strike, expiry, side: units > 0 ? 'sell' : 'buy', units: Math.abs(units), price, charges: 0, isExpiry: true });
        }
        if (!added.length) return orders;
        await PaperOrder.insertMany(added);
        return readOrders(userId);
    };

    // One order at a time for each person, so two quick ones can't spend the same money
    const queues = new Map();
    const inTurn = (userId, task) => {
        const next = (queues.get(userId) || Promise.resolve()).then(task, task);
        const settled = next.catch(() => {}).then(() => { if (queues.get(userId) === settled) queues.delete(userId); });
        queues.set(userId, settled);
        return next;
    };

    const show = async (userId) => {
        const orders = await settle(userId, await readOrders(userId));
        const account = readAccount(orders);
        const contracts = new Map(orders.map(order => [keyOf(order), order.contract]));
        const [live, prices] = await Promise.all([nifty.getLive(), Promise.all(account.open.map(async ({ key }) => [key, (await nifty.getOptionPrice(contracts.get(key)).catch(() => null))?.price ?? null]))]);
        const priceOf = new Map(prices);
        const valued = valueAccount(account, position => priceOf.get(position.key) ?? null, live.price);
        return {
            ...valued, positions: undefined, open: valued.open.map(position => ({ ...position, contract: contracts.get(position.key) })), spot: live.price, isOpen: live.isOpen,
            orders: orders.slice(-100).reverse().map(({ _id, kind, strike, expiry, side, units, price, charges, isExpiry, createdAt }) => ({ id: String(_id), kind, strike, expiry, side, units, price, charges, isExpiry, createdAt }))
        };
    };

    router.get('/paper', async (req, res) => res.json(await inTurn(req.user.id, () => show(req.user.id))));

    // Several legs at once either all happen or none
    router.post('/paper/orders', async (req, res) => {
        const legs = Array.isArray(req.body?.legs) ? req.body.legs.slice(0, 5) : [];
        const areValid = legs.length > 0 && legs.length === req.body.legs.length
            && legs.every(leg => leg && ['buy', 'sell'].includes(leg.side) && Number.isInteger(leg.lots) && leg.lots > 0 && leg.lots <= MAX_LOTS);
        if (!areValid) return res.status(400).json({ error: `Choose buy or sell, and 1 to ${MAX_LOTS} lots` });
        const { isOpen, price: spot } = await nifty.getLive();
        if (!isOpen) return res.status(409).json({ error: 'The market is closed. Practise on a past day until it opens' });

        const found = await Promise.all(legs.map(async ({ id, expiry, side, lots }) => {
            const contract = await nifty.findContract(id, String(expiry || ''));
            return contract && { contract, side, units: lots * contract.lot, last: await nifty.getOptionPrice(id) };
        }));
        if (found.some(leg => !leg)) return res.status(404).json({ error: 'That option does not exist' });
        if (found.some(({ last }) => !last.price || Date.now() / 1000 - last.time > FRESH)) return res.status(409).json({ error: 'That option hardly trades right now, so it has no fair price. Choose one closer to the NIFTY' });

        const userId = String(req.user.id);
        const result = await inTurn(req.user.id, async () => {
            const before = await settle(userId, await readOrders(userId));
            if (before.length + found.length > MAX_ORDERS) return { error: 'This account has too many orders. Start again with a new one' };
            // Bought options first, as they lower the money that sold ones need
            const added = found.sort((a, b) => (a.side === 'buy' ? 0 : 1) - (b.side === 'buy' ? 0 : 1)).map(({ contract: { id, kind, strike, expiry }, side, units, last }) =>
                ({ ...makeOrder({ kind, strike, expiry, side, units, price: fillPrice(last.price, side), time: Date.now() / 1000 }), contract: id }));
            for (let i = 0; i < added.length; i++) {
                const error = whyNot([...before, ...added.slice(0, i)], added[i], spot);
                if (error) return { error };
            }
            await PaperOrder.insertMany(added.map(({ time, ...order }) => ({ ...order, userId, createdAt: new Date(time * 1000) })));
            return show(userId);
        });
        if (result.error) return res.status(400).json(result);
        res.status(201).json(result);
    });

    // Starts again with fresh play money
    router.delete('/paper', async (req, res) => {
        await inTurn(req.user.id, () => PaperOrder.deleteMany({ userId: String(req.user.id) }));
        res.json({ start: START_MONEY });
    });

    return router;
};
