import express from 'express';

const MAX_SESSIONS = 1000; // For each person. Older ones make room.
const MAX_AT_ONCE = 20;
const MAX_TRADES = 200;
const MAX_LEGS = 10;
const MOST = 1e9; // Rupees

const isNumber = (value, low, high) => typeof value === 'number' && Number.isFinite(value) && value >= low && value <= high;
const isMoney = (value) => isNumber(value, -MOST, MOST);
const isMinute = (value) => isNumber(value, 0, 1440);

const cleanLeg = (leg) => (['buy', 'sell'].includes(leg?.side) && ['CE', 'PE'].includes(leg.kind) && isNumber(leg.strike, 1, 1e6) && isNumber(leg.units, 1, 1e6)
    ? { side: leg.side, kind: leg.kind, strike: leg.strike, units: leg.units } : null);

const cleanTrade = (trade) => {
    const legs = Array.isArray(trade?.legs) ? trade.legs.slice(0, MAX_LEGS).map(cleanLeg) : [];
    if (!legs.length || legs.includes(null) || ![trade.paid, trade.gain, trade.charges, trade.peak].every(isMoney) || ![trade.opened, trade.closed].every(isMinute)) return null;
    const { opened, closed, paid, gain, charges, peak } = trade;
    return { legs, opened, closed, paid, gain, charges, peak, stop: trade.stop === true, target: trade.target === true, reason: typeof trade.reason === 'string' ? trade.reason.slice(0, 40) : 'you' };
};

/** What may be stored of a session from a browser, or null if it makes no sense */
export const cleanSession = (session) => {
    const { id, at, date, gain, charges = 0, orders = 0, calls, trades = [] } = session || {};
    if (typeof id !== 'string' || !/^[\w-]{6,64}$/.test(id) || !isNumber(at, 0, Date.now() + 86400000) || typeof date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(date)) return null;
    if (!isMoney(gain) || !isMoney(charges) || !isNumber(orders, 0, 5000) || !Array.isArray(trades) || trades.length > MAX_TRADES) return null;
    const cleaned = trades.map(cleanTrade);
    if (cleaned.includes(null)) return null;
    const hasCalls = isNumber(calls?.total, 0, 1000) && isNumber(calls.right, 0, calls.total);
    return { id, at, date, gain, charges, orders, calls: hasCalls ? { right: calls.right, total: calls.total } : { right: 0, total: 0 }, trades: cleaned };
};

/** Practice days, kept with the account of whoever played them */
export const createPracticeRoutes = ({ TradeSession, authenticate }) => {
    const router = express.Router();
    router.use((req, res, next) => (TradeSession ? next() : res.status(503).json({ error: 'Saving practice days needs a MongoDB database' })), authenticate);

    const list = (userId) => TradeSession.find({ userId }, '-_id -userId').sort({ at: 1, id: 1 }).lean();

    router.get('/', async (req, res) => res.json({ sessions: await list(String(req.user.id)) }));

    // Sends back everything, so the browser doesn't have to ask again
    router.post('/', async (req, res) => {
        const sent = Array.isArray(req.body?.sessions) ? req.body.sessions.slice(0, MAX_AT_ONCE) : [];
        const sessions = sent.map(cleanSession).filter(Boolean);
        if (!sessions.length) return res.status(400).json({ error: 'There is no practice day to save' });
        const userId = String(req.user.id);
        await TradeSession.bulkWrite(sessions.map(session => ({ updateOne: { filter: { userId, id: session.id }, update: { $setOnInsert: session }, upsert: true } })), { ordered: false });
        const extra = await TradeSession.countDocuments({ userId }) - MAX_SESSIONS;
        if (extra > 0) {
            const oldest = await TradeSession.find({ userId }, 'id').sort({ at: 1, id: 1 }).limit(extra).lean();
            await TradeSession.deleteMany({ userId, id: { $in: oldest.map(({ id }) => id) } });
        }
        res.status(201).json({ sessions: await list(userId) });
    });

    router.delete('/', async (req, res) => {
        const { deletedCount } = await TradeSession.deleteMany({ userId: String(req.user.id) });
        res.json({ deleted: deletedCount });
    });

    return router;
};
