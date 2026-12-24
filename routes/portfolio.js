import express from 'express';
import mongoose from 'mongoose';
import { buildPortfolio, buildXray, pointFrom, summarize, toSeconds, toTrades } from '../lib/portfolio.js';

const MAX_ENTRIES = 1000;
const MAX_NUMBER = 1e10;
const KINDS = ['buy', 'sell', 'sip'];
const TYPES = ['mf', 'stock', 'etf'];

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

const isDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !isNaN(toSeconds(value)) && new Date(toSeconds(value) * 1000).toISOString().startsWith(value);

const isPositive = (value) => typeof value === 'number' && value > 0 && value < MAX_NUMBER;

class InvalidEntry extends Error { }

export const createPortfolioRoutes = ({ PortfolioEntry, funds, market, authenticate, requirePro }) => {
    const router = express.Router();

    router.use((req, res, next) => {
        if (PortfolioEntry) return next();
        res.status(503).json({ error: 'The portfolio needs a MongoDB database' });
    }, authenticate);

    /** Prices and details for one investment. Null if it can't be found. */
    const loadItem = async (type, itemId) => {
        if (type === 'mf') {
            const [fund, navs] = await Promise.all([funds.getDetails(itemId), funds.getNavs(itemId)]);
            if (!fund || !navs) return null;
            return {
                name: fund.name,
                prices: navs.history,
                splits: [],
                quote: { price: fund.nav, changePercent: fund.return1d },
                info: {
                    category: fund.category, subCategory: fund.subCategory, fundHouse: fund.fundHouse,
                    expenseRatio: fund.expenseRatio, risk: fund.risk
                },
                details: fund
            };
        }
        const security = await market.findSecurity(itemId);
        if (!security || security.symbol !== itemId || security.type !== type) return null;
        const { prices, splits } = await market.getHistory(security);
        return {
            name: security.name,
            prices: prices.map(({ time, close }) => ({ time, value: close })),
            splits,
            quote: security,
            info: type === 'etf'
                ? { category: 'ETF', subCategory: security.focus || security.assetClass, expenseRatio: security.expenseRatio }
                : { category: 'Stock', subCategory: security.sector }
        };
    };

    const loadPositions = async (entries) => {
        const groups = Map.groupBy(entries, entry => `${entry.type}:${entry.itemId}`);
        const unavailable = [];
        const positions = await Promise.all([...groups.values()].map(async (group) => {
            const { type, itemId, name } = group[0];
            const item = await loadItem(type, itemId).catch(error => {
                console.warn(`Portfolio item ${type} ${itemId} unavailable:`, error.message);
                return null;
            });
            if (!item) {
                unavailable.push(name);
                return null;
            }
            return { ...item, type, itemId, entries: group };
        }));
        return { positions: positions.filter(Boolean), unavailable };
    };

    const findEntries = (req, filter = {}) => PortfolioEntry.find({ userId: String(req.user.id), ...filter }).sort({ date: -1, createdAt: -1 }).lean();

    const load = async (req) => {
        const entries = await findEntries(req);
        const [{ positions, unavailable }, benchmark] = await Promise.all([
            loadPositions(entries),
            entries.length ? market.getBenchmark().then(b => b.value, () => []) : []
        ]);
        return { entries, positions, unavailable, portfolio: buildPortfolio(positions, benchmark) };
    };

    router.get('/', async (req, res) => {
        const { entries, unavailable, portfolio } = await load(req);
        res.json({
            ...portfolio,
            // Left out of the totals because their prices couldn't be loaded
            unavailable,
            entries: entries.map(({ _id, type, itemId, name, kind, date, endDate, units, price, amount }) =>
                ({ id: String(_id), type, itemId, name, kind, date, endDate, units, price, amount }))
        });
    });

    router.get('/xray', requirePro, async (req, res) => {
        const { positions, portfolio } = await load(req);
        const details = new Map(positions.filter(p => p.details).map(p => [p.itemId, p.details]));
        const largest = portfolio.holdings.filter(h => h.type === 'mf').slice(0, 6).map(h => h.itemId);
        res.json({
            ...buildXray(portfolio.holdings, details),
            overlap: largest.length > 1 ? await funds.getOverlap(largest) : null
        });
    });

    /** Checks what the browser sent and fills in the fund price for that day. */
    const readEntry = async (body) => {
        const { type, itemId, kind, date, endDate, units, price, amount } = body || {};
        if (!TYPES.includes(type) || typeof itemId !== 'string' || !itemId || itemId.length > 50) throw new InvalidEntry('Choose a fund, stock or ETF');
        if (!KINDS.includes(kind)) throw new InvalidEntry('Choose buy, sell or SIP');
        if (kind === 'sip' && type !== 'mf') throw new InvalidEntry('SIPs are for mutual funds');
        if (!isDate(date) || date > today()) throw new InvalidEntry('Enter a date that is not in the future');
        if (endDate && (kind !== 'sip' || !isDate(endDate) || endDate < date)) throw new InvalidEntry('The end date must be after the start date');

        const item = await loadItem(type, itemId);
        if (!item) throw new InvalidEntry('That investment could not be found');
        const entry = { type, itemId, name: item.name, kind, date };

        if (type === 'mf' && toSeconds(date) < item.prices[0].time - 5 * 24 * 60 * 60) {
            const first = new Date(item.prices[0].time * 1000).toISOString().slice(0, 10);
            throw new InvalidEntry(`This fund's prices start on ${first}`);
        }
        if (kind === 'sip') {
            if (!isPositive(amount)) throw new InvalidEntry('Enter the monthly amount');
            return { item, entry: { ...entry, amount, endDate: endDate || null } };
        }
        if (isPositive(units) && isPositive(price)) return { item, entry: { ...entry, units, price } };
        if (type !== 'mf') throw new InvalidEntry('Enter the number of shares and the price');

        // For funds, the amount is enough: everyone gets the same price on a day
        const nav = pointFrom(item.prices, toSeconds(date))?.value ?? item.prices.at(-1).value;
        if (isPositive(units)) return { item, entry: { ...entry, units, price: nav } };
        if (!isPositive(amount)) throw new InvalidEntry('Enter the amount or the number of units');
        return { item, entry: { ...entry, units: amount / nav, price: nav } };
    };

    const isOversold = (entries, item) => summarize(toTrades(entries, item.prices, item.splits)).oversold;

    router.post('/entries', async (req, res) => {
        const userId = String(req.user.id);
        try {
            const { item, entry } = await readEntry(req.body);
            if (await PortfolioEntry.countDocuments({ userId }) >= MAX_ENTRIES) throw new InvalidEntry(`You can save up to ${MAX_ENTRIES} entries`);
            if (entry.kind === 'sell') {
                const existing = await findEntries(req, { type: entry.type, itemId: entry.itemId });
                if (isOversold([...existing, entry], item)) throw new InvalidEntry("You can't sell more than you held on that date");
            }
            const saved = await PortfolioEntry.create({ ...entry, userId });
            res.status(201).json({ id: saved.id });
        } catch (error) {
            if (!(error instanceof InvalidEntry)) throw error;
            res.status(400).json({ error: error.message });
        }
    });

    router.delete('/entries/:id', async (req, res) => {
        const filter = { _id: req.params.id, userId: String(req.user.id) };
        const entry = mongoose.isValidObjectId(req.params.id) && await PortfolioEntry.findOne(filter).lean();
        if (!entry) return res.status(404).json({ error: 'Entry not found' });

        if (entry.kind !== 'sell') {
            const others = await findEntries(req, { type: entry.type, itemId: entry.itemId, _id: { $ne: entry._id } });
            if (others.some(other => other.kind === 'sell')) {
                const item = await loadItem(entry.type, entry.itemId);
                if (item && isOversold(others, item)) {
                    return res.status(400).json({ error: 'Delete the later sale of this investment first' });
                }
            }
        }
        await PortfolioEntry.deleteOne(filter);
        res.json({ success: true });
    });

    // Ends a SIP today, keeping its past payments
    router.post('/entries/:id/stop', async (req, res) => {
        const updated = mongoose.isValidObjectId(req.params.id) && await PortfolioEntry.findOneAndUpdate(
            { _id: req.params.id, userId: String(req.user.id), kind: 'sip', date: { $lte: today() } }, { endDate: today() });
        if (!updated) return res.status(404).json({ error: 'SIP not found' });
        res.json({ success: true });
    });

    return router;
};
