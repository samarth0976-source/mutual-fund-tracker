import express from 'express';
import mongoose from 'mongoose';
import { mapLimit } from '../lib/http.js';
import { buildPortfolio, buildXray, mergeStatement, pointFrom, summarize, toSeconds, toTrades } from '../lib/portfolio.js';

const MAX_ENTRIES = 10000;
const MAX_SCHEMES = 300;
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
        const positions = await mapLimit([...groups.values()], 8, async (group) => {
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
        });
        return { positions: positions.filter(Boolean), unavailable };
    };

    const findEntries = (req, filter = {}) => PortfolioEntry.find({ userId: String(req.user.id), ...filter }).sort({ date: -1, createdAt: -1 }).lean();

    const load = async (req) => {
        // Leave out the notes on units that statements started with, where nothing is missing
        const entries = (await findEntries(req)).filter(entry => !entry.opening || entry.units);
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
            entries: entries.map(({ _id, type, itemId, name, kind, date, endDate, units, price, amount, source, opening }) =>
                ({ id: String(_id), type, itemId, name, kind, date, endDate, units, price, amount, imported: Boolean(source), opening: Boolean(opening) }))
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

        if (entry.kind !== 'sell' && entry.kind !== 'payout') {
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

    // ===== Statement import =====
    // The browser reads the statement and sends only funds, dates, units and prices

    router.post('/import/match', async (req, res) => {
        const isins = Array.isArray(req.body?.isins) ? req.body.isins.filter(isin => /^INF[0-9A-Z]{9}$/.test(isin)).slice(0, MAX_SCHEMES) : [];
        res.json({ funds: await funds.findByIsin(isins) });
    });

    /** Checks one fund of a statement. Prices the statement doesn't have come from that day's NAV. */
    const readScheme = async (scheme, { from, to }) => {
        const { code, source, opening, entries } = scheme || {};
        if (!/^\d{1,10}$/.test(code) || !/^[0-9a-f]{32}$/.test(source) || !Array.isArray(entries) || !(opening >= 0 && opening < MAX_NUMBER)) throw new InvalidEntry('The statement could not be read');
        const navs = await funds.getNavs(code);
        if (!navs) throw new InvalidEntry('One of the funds could not be found');
        const name = (await funds.getCatalog()).value.find(fund => fund.code === code)?.name || navs.meta.scheme_name;

        const base = { type: 'mf', itemId: code, name, source };
        const priceOn = (date) => (pointFrom(navs.history, toSeconds(date)) ?? navs.history.at(-1)).value;
        return {
            base, opening,
            openingPrice: priceOn(from),
            entries: entries.map(({ kind, date, units, price, amount }) => {
                if (!isDate(date) || date < from || date > to || date > today()) throw new InvalidEntry('The statement has a date that is not valid');
                if (kind === 'payout' && isPositive(amount)) return { kind, date, amount };
                if (!['buy', 'sell'].includes(kind) || !isPositive(units) || !(price === null || price === 0 || isPositive(price))) {
                    throw new InvalidEntry('The statement has a row that is not valid');
                }
                return { kind, date, units, price: price ?? priceOn(date) };
            })
        };
    };

    const importing = new Set();

    router.post('/import', async (req, res) => {
        const userId = String(req.user.id);
        const { from, to, schemes, replaceManual } = req.body || {};
        if (importing.has(userId)) return res.status(409).json({ error: 'Another import is still running' });
        importing.add(userId);
        try {
            if (!isDate(from) || !isDate(to) || from > to || !Array.isArray(schemes) || !schemes.length || schemes.length > MAX_SCHEMES
                || schemes.reduce((sum, scheme) => sum + (scheme?.entries?.length || 0), 0) > MAX_ENTRIES) {
                throw new InvalidEntry('The statement could not be read');
            }
            const read = await mapLimit(schemes, 8, scheme => readScheme(scheme, { from, to }));
            const [sources, codes] = [new Set(read.map(scheme => scheme.base.source)), new Set(read.map(scheme => scheme.base.itemId))];
            if (sources.size !== read.length) throw new InvalidEntry('The statement lists a fund twice');

            const existing = await findEntries(req);
            const add = read.flatMap(({ base, ...scheme }) => {
                const saved = existing.filter(entry => entry.source === base.source);
                return mergeStatement(scheme, saved, { from, to })
                    .map(({ kind, date, units, price, amount, opening, balance }) => ({ ...base, userId, kind, date, units, price, amount, opening, balance }));
            });
            const remove = existing.filter(entry => sources.has(entry.source)
                || (replaceManual && !entry.source && entry.type === 'mf' && codes.has(entry.itemId)));
            if (existing.length + add.length - remove.length > MAX_ENTRIES) throw new InvalidEntry(`You can save up to ${MAX_ENTRIES} entries`);

            // Add before removing, so a failure in between can't lose anything
            await PortfolioEntry.insertMany(add);
            await PortfolioEntry.deleteMany({ userId, _id: { $in: remove.map(entry => entry._id) } });
            res.status(201).json({ saved: add.length });
        } catch (error) {
            if (!(error instanceof InvalidEntry)) throw error;
            res.status(400).json({ error: error.message });
        } finally {
            importing.delete(userId);
        }
    });

    // Undoes every import, keeping what was typed in
    router.delete('/import', async (req, res) => {
        const { deletedCount } = await PortfolioEntry.deleteMany({ userId: String(req.user.id), source: { $ne: null } });
        res.json({ deleted: deletedCount });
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
