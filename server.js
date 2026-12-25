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
import { createCache } from './lib/cache.js';
import { createFunds } from './lib/funds.js';
import { createFinder } from './lib/finder.js';
import { createHoldings } from './lib/holdings.js';
import { createIpos } from './lib/ipo.js';
import { createMarket } from './lib/market.js';
import { createNews } from './lib/news.js';
import { createCashfreeClient } from './lib/payments.js';
import { listPages, toSitemap } from './lib/sitemap.js';
import { createUserStore } from './lib/userStore.js';
import { createAuth } from './routes/auth.js';
import { createDataRoutes } from './routes/data.js';
import { createPaymentRoutes } from './routes/payments.js';
import { createFinderRoutes } from './routes/finder.js';
import { createPortfolioRoutes } from './routes/portfolio.js';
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

if (useMongo) {
    // Fail quickly while disconnected instead of leaving requests waiting
    mongoose.set('bufferCommands', false);
    // Indexes are built after connecting, below
    mongoose.set('autoIndex', false);
    mongoose.set('autoCreate', false);

    [User, Watchlist, ContactMessage, PortfolioEntry, TradePlan, Snapshot, FinderList] = (await Promise.all([
        import('./models/User.js'), import('./models/Watchlist.js'), import('./models/ContactMessage.js'), import('./models/PortfolioEntry.js'),
        import('./models/TradePlan.js'), import('./models/Snapshot.js'), import('./models/FinderList.js')
    ])).map(module => module.default);

    const connect = async () => {
        try {
            await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
            console.log('✅ Connected to MongoDB');
            await Promise.all([User, Watchlist, ContactMessage, PortfolioEntry, TradePlan, FinderList].map(model => model.createIndexes()))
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

const requireDatabase = (req, res, next) => {
    if (!useMongo || mongoose.connection.readyState === 1) return next();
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

/** JWT_SECRET, or if it isn't set, a random key created once and kept in the database. */
const getJwtSecret = async () => {
    if (!jwtSecret) {
        const settings = mongoose.connection.collection('settings');
        try {
            await settings.updateOne(
                { _id: 'jwtSecret' },
                { $setOnInsert: { value: crypto.randomBytes(48).toString('hex') } },
                { upsert: true }
            );
        } catch (error) {
            if (error.code !== 11000) throw error; // 11000: another request created it first
        }
        jwtSecret = (await settings.findOne({ _id: 'jwtSecret' })).value;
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
const holdings = createHoldings({ PortfolioEntry, funds, market });
const finder = createFinder({ funds, market, ipos, holdings, Snapshot, FinderList, isReady: () => mongoose.connection.readyState === 1 });
const ai = createAi({ cache, apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL || 'gemini-flash-latest' });
const siteUrl = (env.FRONTEND_URL || 'https://mutual-fund-tracker-one.vercel.app').replace(/\/+$/, '');
const cashfree = createCashfreeClient({
    appId: env.CASHFREE_APP_ID,
    secret: env.CASHFREE_SECRET,
    baseUrl: env.CASHFREE_BASE_URL || 'https://api.cashfree.com/pg',
    returnUrlBase: siteUrl
});
const userStore = createUserStore({
    User, userData: [Watchlist, ContactMessage, PortfolioEntry, TradePlan].filter(Boolean), usersFile: env.USERS_FILE || path.join(ROOT, 'users.json')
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
    const connected = mongoose.connection.readyState === 1;
    res.json({
        accounts: useMongo ? (connected ? 'mongodb' : 'unavailable') : 'file',
        payments: cashfree.isConfigured,
        ai: await ai.isAvailable().catch(() => false)
    });
});

app.use('/api/auth', requireDatabase, authRoutes);
app.use('/api/watchlist', requireDatabase, createWatchlistRoutes({ Watchlist, authenticate }));
app.use('/api/portfolio', requireDatabase, createPortfolioRoutes({ PortfolioEntry, holdings, funds, authenticate, requirePro }));
app.use('/api/payment', requireDatabase, createPaymentRoutes({ cashfree, userStore, authenticate }));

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
    const upstream = error.isAxiosError || !req.path.match(/^\/api\/(auth|watchlist|payment|contact)/);
    res.status(upstream ? 502 : 500).json({
        error: upstream ? 'This data is temporarily unavailable. Please try again.' : 'Something went wrong'
    });
});

const port = env.PORT || 3001;
app.listen(port, () => console.log(`Server running on port ${port}`));
