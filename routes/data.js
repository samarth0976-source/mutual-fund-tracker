import express from 'express';
import { rateLimit } from 'express-rate-limit';

const TOP_PERIODS = ['return6m', 'return1y', 'return3y', 'return5y'];

const MAX_QUOTES = 500;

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

    // Everything with a name: funds, stocks and ETFs
    router.get('/search', async (req, res) => {
        const query = String(req.query.q || '').trim().slice(0, 100);
        if (query.length < 2) return res.json({ funds: [], stocks: [], etfs: [] });
        const [foundFunds, securities] = await Promise.allSettled([funds.search(query, 6), market.search(query)]);
        if (foundFunds.status === 'rejected' && securities.status === 'rejected') throw foundFunds.reason;
        res.json({ funds: foundFunds.value || [], stocks: [], etfs: [], ...securities.value });
    });

    router.get('/funds/overlap', authenticate, requirePro, async (req, res) => {
        const codes = [...new Set(String(req.query.codes || '').split(','))].filter(code => /^\d{1,10}$/.test(code));
        if (codes.length < 2 || codes.length > 4) return res.status(400).json({ error: 'Choose two to four funds' });
        res.json(await funds.getOverlap(codes));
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
    router.get('/market/intraday', async (req, res) => send(res, await market.getIntraday(), 'charts'));
    router.get('/market/stocks', async (req, res) => send(res, await market.getStocks(), 'stocks'));

    // NIFTY 50 as [time in seconds, value], oldest first, to compare with
    router.get('/market/benchmark', async (req, res) => {
        const { value } = await market.getBenchmark();
        res.json({ history: value.map(({ time, value: level }) => [time, Math.round(level * 100) / 100]) });
    });

    // Current prices for a watchlist: ?items=mf:120828,stock:RELIANCE
    router.get('/market/quotes', async (req, res) => {
        const items = String(req.query.items || '').split(',').filter(Boolean).slice(0, MAX_QUOTES);
        const [catalog, stocks, etfs] = await Promise.all([funds.getCatalog(), market.getStockIndex(), market.getEtfs()]
            .map(source => source.catch(() => null)));
        const fundsByCode = new Map(catalog?.value.map(fund => [fund.code, fund]));
        const etfsBySymbol = new Map(etfs?.value.map(etf => [etf.symbol, etf]));
        const quotes = {};
        for (const item of items) {
            const [type, id] = [item.slice(0, item.indexOf(':')), item.slice(item.indexOf(':') + 1)];
            const fund = type === 'mf' && fundsByCode.get(id);
            const security = type === 'stock' ? stocks?.bySymbol.get(id) : type === 'etf' ? etfsBySymbol.get(id) : null;
            if (fund) quotes[item] = { price: fund.nav, changePercent: fund.return1d, return1y: fund.return1y };
            else if (security) quotes[item] = { price: security.price, changePercent: security.changePercent, return1y: security.return1y };
        }
        res.json({ quotes });
    });

    router.get('/market/etfs', async (req, res) => send(res, await market.getEtfs(), 'etfs'));

    // Finds by ticker symbol or company name
    router.get('/market/security', async (req, res) => {
        const name = String(req.query.name || '').trim();
        if (!name || name.length > 150) return res.status(400).json({ error: 'A stock name is required' });
        const security = await market.findSecurity(name);
        if (!security) return res.status(404).json({ error: 'Stock not found' });
        const { prices } = await market.getHistory(security);
        res.json({ security: { ...security, history: prices.map(({ time, close }) => [time, Math.round(close * 100) / 100]) } });
    });

    // Separate from the price, because it comes from a slower source
    router.get('/market/company', async (req, res) => {
        const security = await market.findSecurity(String(req.query.symbol || '').slice(0, 50) || ' ');
        const company = security?.type === 'stock' ? await market.getCompany(security) : null;
        if (!company) return res.status(404).json({ error: 'No company details found' });
        const { bySymbol } = await market.getStockIndex();
        res.json({ company: { ...company, peers: company.peers.map(peer => bySymbol.get(peer.symbol)).filter(Boolean) } });
    });

    router.get('/ipo', async (req, res) => {
        const { value: { ongoing, upcoming, closed }, fetchedAt } = await ipos.getIpos();
        res.json({ ongoing, upcoming, closed, updatedAt: new Date(fetchedAt).toISOString() });
    });

    router.get('/ipo/:id', async (req, res) => {
        const ipo = await ipos.getIpo(req.params.id);
        if (!ipo) return res.status(404).json({ error: 'IPO not found' });
        res.json({ ipo });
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
        if (!await ai.isAvailable().catch(() => false)) return res.status(503).json({ error: 'AI analysis is not available right now' });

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
