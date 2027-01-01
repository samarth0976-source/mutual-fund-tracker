import 'dotenv/config';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import compression from 'compression';
import cors from 'cors';
import express from 'express';
import mongoose from 'mongoose';
import { Redis } from '@upstash/redis';

import { createAi } from './lib/ai.js';
import { createAlerts } from './lib/alerts.js';
import { createCache } from './lib/cache.js';
import { createFunds } from './lib/funds.js';
import { createFinder } from './lib/finder.js';
import { createHoldings } from './lib/holdings.js';
import { createIpos } from './lib/ipo.js';
import { createMarket } from './lib/market.js';
import { createNews } from './lib/news.js';
import { createNifty } from './lib/nifty.js';
import { createCashfreeClient } from './lib/payments.js';
import { createKeys, createPush } from './lib/push.js';
import { listPages, toSitemap } from './lib/sitemap.js';
import { createUserStore } from './lib/userStore.js';
import { createAlertRoutes } from './routes/alerts.js';
import { createAuth } from './routes/auth.js';
import { createDataRoutes } from './routes/data.js';
import { createPaymentRoutes } from './routes/payments.js';
import { createFinderRoutes } from './routes/finder.js';
import { createPortfolioRoutes } from './routes/portfolio.js';
import { createPracticeRoutes } from './routes/practice.js';
import { createTradeRoutes } from './routes/trade.js';
import { createWatchlistRoutes } from './routes/watchlists.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const { env } = process;

// ===== Accounts database =====

const useMongo = Boolean(env.MONGODB_URI);
let User = null;
let Watchlist = null;
let ContactMessage = null;
let PortfolioEntry = null;
let TradePlan = null;
let Snapshot = null;
let FinderList = null;
let Alert = null;
let AlertSetting = null;
let PushDevice = null;
let NiftyForecast = null;
let PaperOrder = null;
let OptionDay = null;
let TradeSession = null;

if (useMongo) {
    // Fail quickly while disconnected instead of leaving requests waiting
    mongoose.set('bufferCommands', false);
    // Indexes are built after connecting, below
    mongoose.set('autoIndex', false);
    mongoose.set('autoCreate', false);

    [User, Watchlist, ContactMessage, PortfolioEntry, TradePlan, Snapshot, FinderList, Alert, AlertSetting, PushDevice, NiftyForecast, PaperOrder, OptionDay, TradeSession] = (await Promise.all([
        import('./models/User.js'), import('./models/Watchlist.js'), import('./models/ContactMessage.js'), import('./models/PortfolioEntry.js'),
        import('./models/TradePlan.js'), import('./models/Snapshot.js'), import('./models/FinderList.js'),
        import('./models/Alert.js'), import('./models/AlertSetting.js'), import('./models/PushDevice.js'),
        import('./models/NiftyForecast.js'), import('./models/PaperOrder.js'), import('./models/OptionDay.js'), import('./models/TradeSession.js')
    ])).map(module => module.default);

    const connect = async () => {
        try {
            await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
            console.log('✅ Connected to MongoDB');
            await Promise.all([User, Watchlist, ContactMessage, PortfolioEntry, TradePlan, FinderList, Alert, AlertSetting, PushDevice, NiftyForecast, PaperOrder, OptionDay, TradeSession].map(model => model.createIndexes()))
                .catch(error => console.error('Could not build indexes:', error.message));
        } catch (error) {
            console.error('❌ MongoDB connection failed, retrying in 30 seconds:', error.message);
            setTimeout(connect, 30 * 1000);
        }
    };
    connect();
} else {
    console.log('ℹ️  No MONGODB_URI: accounts are kept in users.json and watchlists are off');
}

const isConnected = () => mongoose.connection.readyState === 1;
const requireDatabase = (req, res, next) => {
    if (!useMongo || isConnected()) return next();
    res.status(503).json({ error: 'Accounts are temporarily unavailable. Please try again in a minute.' });
};

// ===== Login signing key =====

// Anyone who knows this key can log in as any user, so there is no built-in default
const PUBLIC_DEFAULT = 'your-secret-key-change-this-in-production';
let jwtSecret = env.JWT_SECRET && env.JWT_SECRET !== PUBLIC_DEFAULT ? env.JWT_SECRET : null;

if (!jwtSecret && !useMongo) {
    console.error('❌ JWT_SECRET is not set to a private value. Generate one with:');
    console.error(`   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`);
    process.exit(1);
}

/** A secret that is made once and then kept in the database */
const readOrCreate = async (name, create) => {
    const settings = mongoose.connection.collection('settings');
    try {
        await settings.updateOne({ _id: name }, { $setOnInsert: { value: create() } }, { upsert: true });
    } catch (error) {
        if (error.code !== 11000) throw error; // 11000: another request created it first
    }
    return (await settings.findOne({ _id: name })).value;
};

/** JWT_SECRET, or if it isn't set, a random key created once and kept in the database. */
const getJwtSecret = async () => {
    if (!jwtSecret) {
        jwtSecret = await readOrCreate('jwtSecret', () => crypto.randomBytes(48).toString('hex'));
        console.warn('⚠️  JWT_SECRET is not set: using a private key stored in the database');
    }
    return jwtSecret;
};

// ===== Services =====

const redis = env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN
    ? new Redis({ url: env.UPSTASH_REDIS_REST_URL, token: env.UPSTASH_REDIS_REST_TOKEN, retry: false })
    : null;
const cache = createCache(redis);
const market = createMarket(cache);
const funds = createFunds(cache, market);
const ipos = createIpos(cache);
const nifty = createNifty({ cache, Snapshot, NiftyForecast, OptionDay, isReady: isConnected });
const holdings = createHoldings({ PortfolioEntry, funds, market });
const finder = createFinder({ funds, market, ipos, holdings, Snapshot, FinderList, isReady: isConnected });
const ai = createAi({ cache, apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL || 'gemini-flash-latest' });
const DEFAULT_SITE = 'https://mutual-fund-tracker-one.vercel.app';
const siteUrl = (env.FRONTEND_URL || DEFAULT_SITE).replace(/\/+$/, '');
const cashfree = createCashfreeClient({
    appId: env.CASHFREE_APP_ID,
    secret: env.CASHFREE_SECRET,
    baseUrl: env.CASHFREE_BASE_URL || 'https://api.cashfree.com/pg',
    returnUrlBase: siteUrl
});
// Push services know our notifications by this pair of keys, so it must never change
let pushKeys = null;
const getPushKeys = async () => (pushKeys ??= await readOrCreate('pushKeys', createKeys));
const alertModels = useMongo ? { Alert, AlertSetting, PushDevice, TradePlan, Watchlist, PortfolioEntry, Snapshot, User } : null;
const push = createPush({ PushDevice, getKeys: getPushKeys, subject: siteUrl.startsWith('https:') ? siteUrl : DEFAULT_SITE, proxy: env.HTTPS_PROXY });
const alerts = alertModels && createAlerts({ models: alertModels, finder, market, holdings, push, isReady: isConnected });
const userStore = createUserStore({
    User, userData: [Watchlist, ContactMessage, PortfolioEntry, TradePlan, Alert, AlertSetting, PushDevice, PaperOrder, TradeSession].filter(Boolean), usersFile: env.USERS_FILE || path.join(ROOT, 'users.json')
});
const { router: authRoutes, authenticate, requirePro } = createAuth({ User, userStore, getJwtSecret });

// ===== Routes =====

const app = express();

// Number of proxies in front of the server, needed to see real client IPs for rate limiting
app.set('trust proxy', Number(env.TRUST_PROXY ?? 1));
app.disable('x-powered-by');
app.use(compression());
app.use(cors());
// A statement can hold years of transactions
app.use('/api/portfolio/import', express.json({ limit: '3mb' }));
app.use(express.json({ limit: '50kb' }));

app.get('/health', (req, res) => res.send('OK'));

app.get('/api/status', async (req, res) => {
    res.json({
        accounts: useMongo ? (isConnected() ? 'mongodb' : 'unavailable') : 'file',
        payments: cashfree.isConfigured,
        ai: await ai.isAvailable().catch(() => false)
    });
});

app.use('/api/auth', requireDatabase, authRoutes);
app.use('/api/watchlist', requireDatabase, createWatchlistRoutes({ Watchlist, authenticate }));
app.use('/api/portfolio', requireDatabase, createPortfolioRoutes({ PortfolioEntry, holdings, funds, authenticate, requirePro }));
app.use('/api/payment', requireDatabase, createPaymentRoutes({ cashfree, userStore, authenticate }));

app.use('/api/alerts', requireDatabase, createAlertRoutes({ alerts, push, models: alertModels, authenticate }));

app.post('/api/contact', requireDatabase, authenticate, async (req, res) => {
    if (!ContactMessage) return res.status(503).json({ error: 'The contact form is not available right now' });

    const fields = ['name', 'email', 'subject', 'message'];
    if (!fields.every(field => typeof req.body?.[field] === 'string' && req.body[field].trim())) {
        return res.status(400).json({ error: 'All fields are required' });
    }
    const user = await userStore.findById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    try {
        await ContactMessage.create({
            userId: String(req.user.id),
            isPro: user.isPro,
            ...Object.fromEntries(fields.map(field => [field, req.body[field].trim()]))
        });
    } catch (error) {
        if (error.name === 'ValidationError') return res.status(400).json({ error: 'Your message is too long' });
        throw error;
    }
    res.status(201).json({ message: 'Message received' });
});

// Clears cached market data. Needs the ADMIN_KEY value in an x-admin-key header.
app.post('/api/cache/clear', async (req, res) => {
    if (!env.ADMIN_KEY) return res.status(503).json({ error: 'Set ADMIN_KEY to enable this' });
    const digest = (value) => crypto.createHash('sha256').update(value).digest();
    if (!crypto.timingSafeEqual(digest(req.get('x-admin-key') || ''), digest(env.ADMIN_KEY))) {
        return res.status(403).json({ error: 'Admin key required' });
    }
    await cache.clear();
    res.json({ message: 'Cache cleared' });
});

// Who may practise with live prices: "all", or exact usernames with commas between, as "Sam" and "sam" can be
// different people. Nobody unless this is set, as SEBI restricts virtual trading on real-time prices.
const livePractice = (env.LIVE_PRACTICE || '').split(',').map(name => name.trim()).filter(Boolean);
const mayTrade = async ({ id }) => livePractice.includes('all') || (livePractice.length > 0 && livePractice.includes((await userStore.findById(id))?.username));
app.use('/api/practice', requireDatabase, createPracticeRoutes({ TradeSession, authenticate }));
app.use('/api', createTradeRoutes({ nifty, PaperOrder, authenticate, mayTrade }));

// Someone is using the site, so have today's measurements ready by the time they open the finder
app.use('/api/funds/highlights', (req, res, next) => {
    finder.keepFresh();
    next();
});
app.use('/api', createFinderRoutes({ finder, market, TradePlan, authenticate }));
app.use('/api', createDataRoutes({
    funds, market, ipos, news: createNews(cache), ai, authenticate, requirePro
}));
app.use('/api', (req, res) => res.status(404).json({ error: 'API endpoint not found' }));

// Tells search engines about every fund, share and IPO. The website passes requests for it on to here.
app.get('/sitemap.xml', async (req, res) => {
    const urls = await listPages({ funds, market, ipos });
    res.type('application/xml').set('Cache-Control', 'public, max-age=3600, s-maxage=86400').send(toSitemap(siteUrl, urls));
});

// The built frontend, when it is hosted together with the backend
app.use(express.static(path.join(ROOT, 'dist')));
app.get('/{*page}', (req, res, next) => {
    // A missing file is an error, not a page
    if (/^\/(assets|icons)\//.test(req.path)) return res.status(404).send('Not found');
    res.sendFile(path.join(ROOT, 'dist', 'index.html'), (error) => error && next(error));
});

// Express recognises error handlers by their four parameters
app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    // Errors from data sources also have a status, but it isn't about this request
    if (!error.isAxiosError && error.status && error.status < 500) {
        return res.status(error.status).json({ error: error.expose ? error.message : 'Bad request' });
    }
    console.error(`${req.method} ${req.path} failed:`, error.message);
    const upstream = error.isAxiosError || !req.path.match(/^\/api\/(auth|watchlist|payment|contact|alerts)/);
    res.status(upstream ? 502 : 500).json({
        error: upstream ? 'This data is temporarily unavailable. Please try again.' : 'Something went wrong'
    });
});

// While the server is awake. Vercel wakes it at the times in vercel.json for the rest.
if (alerts) setInterval(() => alerts.check().catch(error => console.error('Alerts failed:', error.message)), 15 * 60 * 1000).unref();

// Forecasts are saved before their candle, so the record can't be made up
setInterval(() => nifty.watch().catch(error => console.warn('NIFTY forecast failed:', error.message)), 20 * 1000).unref();

// Real option prices of days that this server slept through
const fillGaps = () => nifty.fillGaps().then(count => count && console.log(`Option prices: filled ${count} lists`), error => console.warn('Option prices could not be filled:', error.message));
setInterval(fillGaps, 3 * 60 * 1000).unref();

// Render's free plan puts a server to sleep after 15 minutes without visits. During trading, visit ourselves.
if (env.RENDER_EXTERNAL_URL) {
    setInterval(async () => {
        if (await nifty.isNeeded().catch(() => false)) await fetch(`${env.RENDER_EXTERNAL_URL}/health`, { signal: AbortSignal.timeout(30 * 1000) }).catch(() => {});
    }, 10 * 60 * 1000).unref();
}

const port = env.PORT || 3001;
app.listen(port, () => console.log(`Server running on port ${port}`));
