import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { KINDS } from '../lib/alerts.js';
import { isDevice } from '../lib/push.js';

const SHOWN = 30;
const MAX_DEVICES = 10;

/** Someone's alerts and how they get them. `models` is null without a database. */
export const createAlertRoutes = ({ alerts, push, models, authenticate }) => {
    const router = express.Router();
    if (!models) {
        router.use((req, res) => res.status(503).json({ error: 'Alerts need a MongoDB database' }));
        return router;
    }
    const { Alert, AlertSetting, PushDevice } = models;

    // Vercel calls this on a schedule, which also wakes the server. The work goes on after the answer.
    router.get('/check', (req, res) => {
        alerts.check().catch(error => console.error('Alerts failed:', error.message));
        res.status(202).json({ started: true });
    });

    router.use(authenticate);

    router.get('/', async (req, res) => {
        const userId = String(req.user.id);
        const [list, unread, settings] = await Promise.all([
            Alert.find({ userId }).sort({ createdAt: -1 }).limit(SHOWN).lean(), Alert.countDocuments({ userId, readAt: null }), AlertSetting.findOne({ userId }).lean()
        ]);
        res.json({
            alerts: list.map(({ _id, kind, title, text, path, createdAt, readAt }) => ({ id: String(_id), kind, title, text, path, createdAt, isNew: !readAt })),
            unread, settings: Object.fromEntries(KINDS.map(kind => [kind, settings?.[kind] !== false]))
        });
    });

    router.post('/read', async (req, res) => {
        await Alert.updateMany({ userId: String(req.user.id), readAt: null }, { readAt: new Date() });
        res.json({ success: true });
    });

    router.put('/settings', async (req, res) => {
        const changes = Object.entries(req.body || {});
        if (!changes.length || !changes.every(([kind, value]) => KINDS.includes(kind) && typeof value === 'boolean')) return res.status(400).json({ error: 'Choose which alerts you want' });
        const userId = String(req.user.id);
        await AlertSetting.updateOne({ userId }, { $set: Object.fromEntries(changes) }, { upsert: true, setDefaultsOnInsert: true });
        res.json({ success: true });
    });

    // ===== Phones and browsers =====

    router.get('/key', async (req, res) => res.json({ key: await push.getPublicKey() }));

    router.post('/devices', async (req, res) => {
        if (!isDevice(req.body)) return res.status(400).json({ error: "This browser's notifications aren't supported" });
        const { endpoint, keys: { p256dh, auth } } = req.body;
        const userId = String(req.user.id);
        if (!await PushDevice.exists({ endpoint }) && await PushDevice.countDocuments({ userId }) >= MAX_DEVICES) {
            // The oldest one is most likely no longer in use
            await PushDevice.findOneAndDelete({ userId }, { sort: { createdAt: 1 } });
        }
        // A shared browser belongs to whoever turned it on last
        await PushDevice.updateOne({ endpoint }, { userId, keys: { p256dh, auth }, createdAt: new Date() }, { upsert: true });
        res.status(201).json({ success: true });
    });

    router.delete('/devices', async (req, res) => {
        const { endpoint } = req.body || {};
        if (typeof endpoint !== 'string') return res.status(400).json({ error: 'Unknown device' });
        await PushDevice.deleteOne({ endpoint, userId: String(req.user.id) });
        res.json({ success: true });
    });

    const testLimiter = rateLimit({
        windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false,
        keyGenerator: (req) => String(req.user.id), message: { error: 'You sent many tests. Please try again later.' }
    });
    router.post('/test', testLimiter, async (req, res) => {
        const sent = await push.send(req.user.id, { key: 'test', title: 'Alerts are on', text: 'This is how FundX will tell you when something happens.', path: '/settings' });
        if (!sent) return res.status(502).json({ error: 'The test could not be sent. Turn alerts off and on again.' });
        res.json({ sent });
    });

    return router;
};
