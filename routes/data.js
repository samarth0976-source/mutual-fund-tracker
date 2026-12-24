import express from 'express';
import { rateLimit } from 'express-rate-limit';

const TOP_PERIODS = ['return6m', 'return1y', 'return3y', 'return5y'];

const byHighest = (key) => (a, b) => b[key] - a[key];

/** Market data. Every reply says when its data was fetched, in `updatedAt`. */
export const createDataRoutes = ({ funds, market, ipos, news, ai, authenticate, requirePro }) => {
    const router = express.Router();

    const send = (res, { value, fetchedAt }, name) =>
        res.json({ [name]: value, updatedAt: new Date(fetchedAt).toISOString() });

    router.get('/funds', async (req, res) => send(res, await funds.getCatalog(), 'funds'));

    // For the dashboard: the largest funds, and the best performers over a period
    router.get('/funds/highlights', async (req, res) => {
        const period = TOP_PERIODS.includes(req.query.period) ? req.query.period : 'return1y';
        const { value, fetchedAt } = await funds.getCatalog();
        res.json({
            largest: value.filter(f => f.category === 'Equity' && f.aum !== null).sort(byHighest('aum')).slice(0, 6),
            top: value.filter(f => f[period] !== null).sort(byHighest(period)).slice(0, 10),
            totalFunds: value.length,
            updatedAt: new Date(fetchedAt).toISOString()
        });
    });

    router.get('/funds/search', authenticate, requirePro, async (req, res) => {
        const query = String(req.query.q || '').trim();
        res.json({ funds: query.length < 3 ? [] : await funds.search(query) });
    });

    router.get('/funds/:code', async (req, res) => {
        const fund = await funds.getDetails(req.params.code);
        if (!fund) return res.status(404).json({ error: 'Fund not found' });
        res.json({ fund });
    });

    // Daily NAVs as [time in seconds, NAV], oldest first
    router.get('/funds/:code/history', async (req, res) => {
        const navs = await funds.getNavs(req.params.code);
        if (!navs) return res.status(404).json({ error: 'Fund not found' });
        res.json({ history: navs.history.map(({ time, value }) => [time, value]) });
    });

    router.get('/market/indices', async (req, res) => send(res, await market.getIndices(), 'indices'));
    router.get('/market/etfs', async (req, res) => send(res, await market.getEtfs(), 'etfs'));

    // Finds by ticker symbol or company name
    router.get('/market/security', async (req, res) => {
        const name = String(req.query.name || '').trim();
        if (!name || name.length > 150) return res.status(400).json({ error: 'A stock name is required' });
        const security = await market.findSecurity(name);
        if (!security) return res.status(404).json({ error: 'Stock not found' });
        res.json({ security: { ...security, history: (await market.getHistory(security)).map(({ time, close }) => [time, close]) } });
    });

    router.get('/ipo', async (req, res) => {
        const { value, fetchedAt } = await ipos.getIpos();
        res.json({ ...value, updatedAt: new Date(fetchedAt).toISOString() });
    });

    router.get('/news', authenticate, async (req, res) => send(res, await news.getNews(), 'news'));

    // Each analysis costs money, so limit them per user
    const aiLimiter = rateLimit({
        windowMs: 60 * 60 * 1000,
        limit: 20,
        standardHeaders: true,
        legacyHeaders: false,
        keyGenerator: (req) => String(req.user.id),
        message: { error: 'You have reached the hourly limit for AI analysis. Please try again later.' }
    });

    router.post('/ai/analyze', authenticate, aiLimiter, async (req, res) => {
        if (!ai.isConfigured) return res.status(503).json({ error: 'AI analysis is not available right now' });

        // Built from our own data, not from what the browser sends
        const fund = await funds.getDetails(req.body?.fundCode);
        if (!fund) return res.status(404).json({ error: 'AI analysis is not available for this fund' });
        try {
            res.json({ analysis: await ai.analyzeFund(fund) });
        } catch (error) {
            console.error('AI analysis error:', error.response?.data?.error?.message || error.message);
            res.status(502).json({ error: 'AI analysis failed. Please try again later.' });
        }
    });

    return router;
};
