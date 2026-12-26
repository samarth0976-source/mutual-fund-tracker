import { buildPlan, describeFund, describeShare, explainShare, groupOf, judgeHoldings, judgeIpo, pickEtfs, pickShares, rankFunds } from './advice.js';
import { FUND_RANKING_EVIDENCE } from './evidence.js';
import { createPatience, mapLimit } from './http.js';
import { measure } from './metrics.js';
import { lastWeek, measureWeeks, scoreShares, SHARE_EVIDENCE, TRAINED } from './score.js';

const HOUR = 60 * 60 * 1000;
const MAX_AGE = 20 * HOUR;
const PARALLEL = 6; // Gentle on the sources, and on a small server
const SAVE_EVERY = 250;
const COMPLETE = 0.95; // Share that must be measured before a list is recorded
const TRY_AGAIN_AFTER = HOUR / 2;
const BEST_CHOICES = 3;
const ENOUGH_TO_COMPARE = 300;

const MIN_AUM = 100; // Crore rupees
const MIN_PRICE = 15;
const CANDIDATES = 700; // By money traded lately. The 500 that traded most over half a year are then rated.
const MIN_ETF_TRADED = 1e6; // Rupees a day

export const NEEDS = {
    horizon: ['months', 'short', 'medium', 'long'],
    fall: [2, 10, 20, 35, 100],
    aim: ['steady', 'growth', 'tax']
};
export const SHARE_HORIZONS = Object.keys(SHARE_EVIDENCE);

/** The lists whose results are recorded every week */
export const RECORDED = [
    { id: 'buy-year', label: 'Shares to buy for a year or more', horizon: 'year', verdict: 'buy' },
    { id: 'buy-months', label: 'Shares to buy for a few months', horizon: 'months', verdict: 'buy' },
    { id: 'avoid-year', label: 'Shares to avoid', horizon: 'year', verdict: 'avoid' },
    { id: 'best-funds', label: 'Best ranked equity funds', types: ['Large Cap', 'Flexi Cap', 'Mid Cap', 'Small Cap', 'Aggressive Hybrid'] },
    { id: 'best-bond-funds', label: 'Best ranked bond funds', types: ['Short Term', 'Corporate Bond', 'Liquid'] }
];
/** Lists the finder no longer makes. What they showed stays public. */
const ENDED = [
    { id: 'funds-steady', label: 'Funds: 1 to 3 years, falls under 10%' },
    { id: 'funds-growth', label: 'Funds: over 5 years, growth, falls under 35%' },
    { id: 'stocks-steady', label: 'Shares that move the least' },
    { id: 'stocks-trend', label: 'Shares near their 52-week high' },
    { id: 'stocks-dividend', label: 'Shares that pay dividends' }
];

/** The order in which types of funds are shown */
const TYPE_ORDER = [
    'Large Cap', 'Flexi Cap', 'Large & MidCap', 'Mid Cap', 'Small Cap', 'Multi Cap', 'Focused', 'Value Oriented', 'ELSS',
    'Aggressive Hybrid', 'Dynamic Asset Allocation', 'Multi Asset Allocation', 'Equity Savings', 'Conservative Hybrid', 'Arbitrage',
    'Short Term', 'Corporate Bond', 'Banking and PSU Debt', 'Liquid', 'Money Market'
];

const DEMAND_LEVELS = [0, 2, 10, 50];

const median = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    if (!sorted.length) return null;
    const middle = (sorted.length - 1) / 2;
    return Math.round(((sorted[Math.floor(middle)] + sorted[Math.ceil(middle)]) / 2) * 100) / 100;
};

/** How recent IPOs opened on their first day, by how often they were subscribed. From real listings only. */
export const measureIpos = (closed) => {
    const listed = closed.filter(ipo => ipo.isListed && ipo.subscription && ipo.listingGain !== null);
    return ['Mainboard', 'SME'].flatMap(type => DEMAND_LEVELS.map((from, i) => {
        const to = DEMAND_LEVELS[i + 1] ?? null;
        const gains = listed.filter(ipo => ipo.type === type && ipo.subscription >= from && (to === null || ipo.subscription < to)).map(ipo => ipo.listingGain).sort((a, b) => a - b);
        return gains.length ? {
            type, from, to, count: gains.length,
            openedHigher: Math.round((gains.filter(gain => gain > 0).length / gains.length) * 100),
            middle: median(gains), worst: gains[0], best: gains.at(-1)
        } : { type, from, to, count: 0 };
    }));
};

export const demandLevel = (levels, { type, subscription }) => (subscription
    ? levels.find(level => level.type === type && subscription >= level.from && (level.to === null || subscription < level.to)) || null : null);

/** The Monday of a week in India, as YYYY-MM-DD */
export const mondayOf = (now) => {
    const india = new Date(now + 5.5 * HOUR);
    india.setUTCDate(india.getUTCDate() - ((india.getUTCDay() + 6) % 7));
    return india.toISOString().slice(0, 10);
};

/**
 * Measures every fund, ETF and much-traded share once a day in the background, rates them, and answers
 * from the last measurements meanwhile. `Snapshot` and `FinderList` are null without a database.
 */
export const createFinder = ({ funds, market, ipos, holdings = null, Snapshot = null, FinderList = null, isReady = () => true, patience = createPatience, week = lastWeek }) => {
    // Codes mapped to measurements, each with the time it was made in `at`
    const metrics = { funds: new Map(), etfs: new Map(), stocks: new Map() };
    const ratings = { shares: new Map(), at: null };
    const progress = { running: false, done: 0, total: 0 };
    let [restored, nextUpdate, ranks] = [null, 0, new Map()];

    const updateRanks = async () => {
        ranks = rankFunds((await funds.getCatalog()).value, metrics.funds);
    };

    const write = async (name, data) => {
        if (!Snapshot) return;
        await Snapshot.findByIdAndUpdate(`finder-${name}`, { data, savedAt: new Date() }, { upsert: true })
            .catch(error => console.warn(`Could not save ${name}:`, error.message));
    };
    const save = (kind) => write(kind, Object.fromEntries(metrics[kind]));

    /** Reads what was measured before a restart */
    const restore = () => (restored ??= (async () => {
        if (!Snapshot || !isReady()) {
            restored = null; // Try again once the database is there
            return;
        }
        for (const kind of Object.keys(metrics)) {
            const saved = await Snapshot.findById(`finder-${kind}`).lean();
            for (const [code, value] of Object.entries(saved?.data || {})) metrics[kind].set(code, value);
        }
        const saved = await Snapshot.findById('finder-ratings').lean();
        if (saved?.data?.shares) Object.assign(ratings, { shares: new Map(saved.data.shares.map(share => [share.symbol, share])), at: saved.data.at });
        await updateRanks();
    })().catch(error => {
        restored = null;
        console.warn('Could not read the finder measurements:', error.message);
    }));

    const isOld = (item) => !item || Date.now() - item.at > MAX_AGE;
    // Shares are compared over the same weeks
    const isOldShare = (item) => isOld(item) || !item.splits || item.measuredFor !== week();

    /** Measures what is missing or old with `load`. Returns whether nearly everything is up to date now. */
    const update = async (kind, codes, load, isDue = isOld) => {
        const wanted = new Set(codes);
        for (const code of metrics[kind].keys()) if (!wanted.has(code)) metrics[kind].delete(code);
        const due = codes.filter(code => isDue(metrics[kind].get(code)));
        progress.total += due.length;
        const patiently = patience();
        const reasons = new Map();
        let sinceSave = 0;
        await mapLimit(due, PARALLEL, async (code) => {
            try {
                metrics[kind].set(code, { ...await patiently(() => load(code)), at: Date.now() });
            } catch (error) {
                // Keep yesterday's measurement and try again next time
                reasons.set(error.message, (reasons.get(error.message) || 0) + 1);
            }
            progress.done++;
            if (++sinceSave >= SAVE_EVERY) {
                sinceSave = 0;
                await save(kind);
            }
        });
        if (due.length) await save(kind);
        const failures = [...reasons.values()].reduce((sum, count) => sum + count, 0);
        if (failures) {
            const [[reason]] = [...reasons].sort((a, b) => b[1] - a[1]);
            console.warn(`Finder: ${failures} of ${due.length} ${kind} could not be measured, mostly: ${reason}`);
        }
        return codes.filter(code => !isDue(metrics[kind].get(code))).length >= codes.length * COMPLETE;
    };

    /** Rates shares against each other. Keeps the old ratings if something goes wrong. */
    const rate = async (stocks) => {
        const results = await market.loadResults();
        const sectors = new Map(stocks.map(stock => [stock.symbol, stock.sector]));
        const rated = scoreShares([...metrics.stocks].filter(([, item]) => item.week === week())
            .map(([symbol, weeks]) => ({ symbol, sector: sectors.get(symbol), weeks, results: results.get(symbol) })));
        if (!rated.length) throw new Error('Not enough shares to rate');
        const shorten = (values) => Object.fromEntries(Object.entries(values).map(([name, value]) => [name, typeof value === 'number' ? Number(value.toPrecision(6)) : value]));
        const shares = rated.map(share => ({ ...share, facts: shorten(share.facts), places: shorten(share.places) }));
        Object.assign(ratings, { shares: new Map(shares.map(share => [share.symbol, share])), at: Date.now() });
        await write('ratings', { shares, at: ratings.at });
    };

    const measureAll = async () => {
        Object.assign(progress, { running: true, done: 0, total: 0 });
        try {
            await restore();
            const [{ value: catalog }, { value: stocks }, { value: etfs }] = await Promise.all([funds.getCatalog(), market.getStocks(), market.getEtfs()]);
            const traded = stocks.filter(s => s.price >= MIN_PRICE && s.averageVolume)
                .sort((a, b) => b.averageVolume * b.price - a.averageVolume * a.price).slice(0, CANDIDATES).map(s => s.symbol);
            // Shares in a recorded list are followed even if they are hardly traded any more
            const recorded = FinderList && isReady() ? new Set(await FinderList.distinct('items.itemId')) : new Set();
            const followed = [...new Set([...traded, ...stocks.map(s => s.symbol).filter(symbol => recorded.has(symbol))])];
            const complete = [];
            complete.push(await update('stocks', followed, async (symbol) => {
                const { bars, splits } = await market.loadWeekly(symbol);
                return { ...measureWeeks(bars, week()), splits, measuredFor: week() };
            }, isOldShare));
            if (complete[0]) await rate(stocks);
            complete.push(await update('etfs', etfs.filter(etf => etf.valueTraded >= MIN_ETF_TRADED).map(etf => etf.symbol),
                async (symbol) => measure(await market.loadDaily(symbol)) || { holding: {} }));
            complete.push(await update('funds', catalog.filter(fund => fund.aum >= MIN_AUM && /^\d+$/.test(fund.code)).map(fund => fund.code),
                async (code) => {
                    const { history } = await funds.loadNavs(code);
                    // Every fund has prices, so an empty answer is a mistake and not a fact
                    if (!history.length) throw new Error('No prices received');
                    return measure(history.map(({ time, value }) => [time, value])) || { holding: {} };
                }));
            await updateRanks();
            // A list made from half the data would say nothing about the finder, so it isn't recorded
            const isComplete = complete.every(Boolean);
            nextUpdate = Date.now() + (isComplete ? MAX_AGE : TRY_AGAIN_AFTER);
            if (isComplete) await record();
        } catch (error) {
            nextUpdate = Date.now() + TRY_AGAIN_AFTER;
            console.error('Finder update failed:', error.message);
        } finally {
            progress.running = false;
        }
    };

    // Everyone who asks while it runs waits for the same one
    let updating = null;
    const refresh = () => (updating ??= measureAll().finally(() => { updating = null; }));

    /** Starts an update in the background when the measurements are a day old, or are missing. */
    const keepFresh = async () => {
        await restore();
        if (!updating && Date.now() > nextUpdate) refresh();
    };
    /** The same, but waits until it is done, which can take minutes */
    const makeFresh = async () => {
        await keepFresh();
        await updating;
    };

    /** The verdict on every share and fund, with why. Null while too much is missing to compare with another day. */
    const getVerdicts = async () => {
        if (ratings.shares.size < ENOUGH_TO_COMPARE || ranks.size < ENOUGH_TO_COMPARE) return null;
        const [{ bySymbol }, { value: catalog }] = await Promise.all([stockPrices(), funds.getCatalog()]);
        const names = new Map(catalog.map(fund => [fund.code, fund.name]));
        return {
            shares: [...ratings.shares.values()].map(share => ({ itemId: share.symbol, name: bySymbol.get(share.symbol)?.name || share.symbol, verdict: share.ratings.year.verdict, why: explainShare(share).risks[0] })),
            funds: [...ranks].map(([code, { verdict, place, of, type }]) => ({ itemId: code, name: names.get(code) || code, verdict, why: `It ranks ${place} of ${of} ${type} funds` }))
        };
    };

    /** When something was worked out, and how far the first time has got. Later updates happen unnoticed. */
    const describe = (isMissing, at) => ({
        measuredAt: at ? new Date(at).toISOString() : null,
        preparing: isMissing && progress.running ? { done: progress.done, total: progress.total } : null
    });
    const fundsAt = () => [...metrics.funds.values()].reduce((oldest, item) => Math.min(oldest, item.at), Infinity);
    const describeFunds = () => describe(progress.running && ranks.size < 100, ranks.size ? fundsAt() : null);
    const describeShares = () => describe(!ratings.shares.size, ratings.at);

    const stockPrices = async () => {
        const { value, fetchedAt } = await market.getStocks();
        return { bySymbol: new Map(value.map(stock => [stock.symbol, stock])), pricesAt: new Date(fetchedAt).toISOString() };
    };

    const describeAll = (shares, bySymbol, horizon) => shares.filter(share => bySymbol.has(share.symbol)).map(share => describeShare(share, bySymbol.get(share.symbol), horizon));

    /** What to buy and avoid among shares */
    const findShares = async (horizon) => {
        await keepFresh();
        const { bySymbol, pricesAt } = await stockPrices();
        const all = [...ratings.shares.values()];
        const count = (verdict) => all.filter(share => share.ratings[horizon].verdict === verdict).length;
        return {
            buy: describeAll(pickShares(all, horizon), bySymbol, horizon),
            avoid: describeAll(pickShares(all, horizon, { count: 10, verdict: 'avoid' }), bySymbol, horizon),
            counts: { rated: all.length, buy: count('buy'), hold: count('hold'), avoid: count('avoid') },
            evidence: SHARE_EVIDENCE[horizon], trained: TRAINED, pricesAt, ...describeShares()
        };
    };

    /** The rating of one share, for both horizons. Null if it isn't rated. */
    const findShare = async (symbol) => {
        await keepFresh();
        const share = ratings.shares.get(symbol);
        const { bySymbol, pricesAt } = await stockPrices();
        if (!share || !bySymbol.has(symbol)) return null;
        return {
            horizons: Object.fromEntries(SHARE_HORIZONS.map(horizon => [horizon, { ...describeShare(share, bySymbol.get(symbol), horizon), evidence: SHARE_EVIDENCE[horizon] }])),
            rated: ratings.shares.size, pricesAt, ...describeShares()
        };
    };

    const rankedFunds = async () => (await funds.getCatalog()).value.filter(fund => ranks.has(fund.code))
        .map(fund => describeFund(fund, ranks.get(fund.code), metrics.funds.get(fund.code))).sort((a, b) => a.place - b.place);

    /** The cheapest large fund that follows the NIFTY 50 */
    const findIndexFunds = async () => (await funds.getCatalog()).value
        .filter(fund => fund.isIndex && /nifty 50( index| plan|$)/i.test(fund.name) && !/equal|value|elss|quality|arbitrage/i.test(fund.name) && fund.aum >= 500 && fund.expenseRatio)
        .sort((a, b) => a.expenseRatio - b.expenseRatio).slice(0, 3);

    /** The best funds of every type, and the cheapest ETF of every kind */
    const findFunds = async () => {
        await keepFresh();
        const [ranked, index, { value: etfs, fetchedAt }] = await Promise.all([rankedFunds(), findIndexFunds(), market.getEtfs()]);
        const place = (type) => (TYPE_ORDER.includes(type) ? TYPE_ORDER.indexOf(type) : TYPE_ORDER.length);
        return {
            types: [...Map.groupBy(ranked, fund => fund.type)].map(([type, members]) => ({ type, group: members[0].group, of: members[0].of, best: members.slice(0, 5), worst: members.slice(-3).reverse() }))
                .sort((a, b) => place(a.type) - place(b.type) || a.type.localeCompare(b.type)),
            index: index.map(fund => describeFund(fund, null, metrics.funds.get(fund.code))),
            etfs: pickEtfs(etfs, metrics.etfs), evidence: FUND_RANKING_EVIDENCE, ranked: ranked.length, pricesAt: new Date(fetchedAt).toISOString(), ...describeFunds()
        };
    };

    /** The rank of one fund within its type. Null if it isn't ranked. */
    const findFund = async (code) => {
        await keepFresh();
        const fund = (await rankedFunds()).find(item => item.code === code);
        return fund ? { fund, evidence: FUND_RANKING_EVIDENCE[groupOf(fund)], from: FUND_RANKING_EVIDENCE.from, to: FUND_RANKING_EVIDENCE.to, ...describeFunds() } : null;
    };

    /** What someone holds, with the size of the companies. Empty for visitors. */
    const holdingsOf = async (userId) => {
        if (!userId || !holdings?.isAvailable) return [];
        const [{ portfolio }, { bySymbol }] = await Promise.all([holdings.load(userId), stockPrices()]);
        return portfolio.holdings.map(holding => ({ ...holding, marketCap: bySymbol.get(holding.itemId)?.marketCap }));
    };

    /** What to buy with an amount of money, for someone's needs and next to what they already own */
    const makePlan = async (needs, userId) => {
        await keepFresh();
        const [ranked, index, { value: etfs }, { bySymbol, pricesAt }, owned] = await Promise.all([rankedFunds(), findIndexFunds(), market.getEtfs(), stockPrices(), holdingsOf(userId)]);
        if (!ranked.length) return { items: null, ...describeFunds(), preparing: { done: progress.done, total: progress.total } };
        const best = (type) => ranked.filter(fund => fund.type === type).slice(0, BEST_CHOICES).map(fund => ({
            type: 'mf', itemId: fund.code, name: fund.name, minimum: needs.mode === 'sip' ? fund.minSip : fund.minOnce, expenseRatio: fund.expenseRatio, fall: fund.fall,
            why: `Ranks ${fund.place} of ${fund.of} ${fund.type} funds over the last three years`
        }));
        const gold = pickEtfs(etfs, metrics.etfs).filter(etf => etf.kind === 'Gold')
            .map(etf => ({ type: 'etf', itemId: etf.symbol, name: etf.name, price: etf.price, minimum: etf.price, expenseRatio: etf.expenseRatio, fall: etf.fall, why: 'The cheapest gold ETF that is easy to sell' }));
        const options = {
            large: index.map(fund => ({
                type: 'mf', itemId: fund.code, name: fund.name, minimum: needs.mode === 'sip' ? fund.minSip : fund.minOnce, expenseRatio: fund.expenseRatio, fall: metrics.funds.get(fund.code)?.fall ?? null,
                why: `Owns the 50 largest companies for ${fund.expenseRatio.toFixed(2)}% a year`
            })),
            mid: best('Mid Cap'), gold, bonds: best('Short Term'), cash: best('Liquid')
        };
        // ELSS funds save tax and own companies of all sizes
        if (needs.aim === 'tax') Object.assign(options, { large: best('ELSS'), mid: [] });
        const wantsShares = needs.shares && ['medium', 'long'].includes(needs.horizon) && needs.fall >= 35 && needs.aim !== 'tax';
        const shares = wantsShares ? describeAll(pickShares([...ratings.shares.values()].filter(share => !owned.some(h => h.itemId === share.symbol)), 'year', { count: 40, perSector: 2 }), bySymbol, 'year') : [];
        return { ...buildPlan({ needs, options, holdings: owned, ranks, shares }), evidence: { funds: FUND_RANKING_EVIDENCE, shares: SHARE_EVIDENCE.year }, pricesAt, ...describeFunds() };
    };

    /** A verdict on everything someone holds */
    const reviewHoldings = async (userId) => {
        await keepFresh();
        return { holdings: judgeHoldings(await holdingsOf(userId), { ranks, shares: ratings.shares }), ...describeFunds() };
    };

    const findIpos = async () => {
        const { value, fetchedAt } = await ipos.getIpos();
        const levels = measureIpos(value.history);
        const show = (ipo) => {
            const demand = demandLevel(levels, ipo);
            return { ...ipo, demand, verdict: judgeIpo({ ...ipo, demand }) };
        };
        return {
            open: value.ongoing.map(show).sort((a, b) => (b.subscription || 0) - (a.subscription || 0)),
            upcoming: value.upcoming.filter(ipo => ipo.openDate).map(show),
            // Bidding is over but trading hasn't started
            waiting: value.closed.filter(ipo => !ipo.isListed).map(ipo => ({ ...show(ipo), verdict: null })),
            levels, listed: levels.reduce((sum, level) => sum + level.count, 0),
            updatedAt: new Date(fetchedAt).toISOString()
        };
    };

    /** The items of a recorded list right now, as { type, itemId, name, price } */
    const listItems = async ({ types, horizon, verdict }) => {
        if (types) {
            return (await rankedFunds()).filter(fund => types.includes(fund.type) && fund.verdict === 'buy').map(f => ({ type: 'mf', itemId: f.code, name: f.name, price: f.nav }));
        }
        const { bySymbol } = await stockPrices();
        return pickShares([...ratings.shares.values()], horizon, { verdict }).map(share => bySymbol.get(share.symbol)).filter(Boolean)
            .map(stock => ({ type: 'stock', itemId: stock.symbol, name: stock.name, price: stock.price }));
    };

    /** Saves this week's lists once, before anyone can know how they turn out. */
    const record = async () => {
        if (!FinderList || !isReady()) return;
        const date = mondayOf(Date.now());
        const nifty = (await market.getIndices()).value.find(index => index.name === 'NIFTY 50')?.price ?? null;
        for (const list of RECORDED) {
            if (await FinderList.exists({ list: list.id, date })) continue;
            const items = await listItems(list);
            // Two servers can do this at the same moment; the first one counts
            if (items.length) await FinderList.create({ list: list.id, date, items, nifty }).catch(error => { if (error.code !== 11000) throw error; });
        }
    };

    /** How every recorded list has done since, good or bad, next to the NIFTY 50. */
    const getRecord = async () => {
        if (!FinderList) return { lists: [] };
        await restore();
        const [saved, catalog, stocks, indices] = await Promise.all([
            FinderList.find().sort({ date: -1 }).lean(), funds.getCatalog(), market.getStockIndex(), market.getIndices()
        ]);
        const navs = new Map(catalog.value.map(fund => [fund.code, fund.nav]));
        const nifty = indices.value.find(index => index.name === 'NIFTY 50')?.price;

        const change = ({ type, itemId, price }, savedAt) => {
            const now = type === 'mf' ? navs.get(itemId) : stocks.bySymbol.get(itemId)?.price;
            // Each share became `ratio` shares in a split, which isn't a loss
            const ratio = (type === 'stock' && metrics.stocks.get(itemId)?.splits || [])
                .filter(split => split.time * 1000 > savedAt).reduce((product, split) => product * split.ratio, 1);
            return now && price ? ((now * ratio) / price - 1) * 100 : null;
        };
        return {
            lists: [...RECORDED, ...ENDED.map(list => ({ ...list, ended: true }))].map(({ id, label, ended = false }) => ({
                id, label, ended,
                weeks: saved.filter(entry => entry.list === id).map(entry => {
                    const items = entry.items.map(item => ({ type: item.type, itemId: item.itemId, name: item.name, change: change(item, entry.createdAt.getTime()) }));
                    const known = items.map(item => item.change).filter(value => value !== null);
                    return {
                        date: entry.createdAt.toISOString().slice(0, 10), items,
                        average: known.length ? known.reduce((sum, value) => sum + value, 0) / known.length : null,
                        up: known.filter(value => value > 0).length,
                        nifty: nifty && entry.nifty ? (nifty / entry.nifty - 1) * 100 : null
                    };
                })
            }))
        };
    };

    return { makePlan, findShares, findShare, findFunds, findFund, reviewHoldings, findIpos, getRecord, getVerdicts, keepFresh, makeFresh };
};
