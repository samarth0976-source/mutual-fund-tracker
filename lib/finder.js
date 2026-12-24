import { FUND_EVIDENCE, PICKING_EVIDENCE, STOCK_EVIDENCE } from './evidence.js';
import { createPatience, mapLimit } from './http.js';
import { consistency, HOLDING_MONTHS, measure, measureStock } from './metrics.js';

const HOUR = 60 * 60 * 1000;
const MAX_AGE = 20 * HOUR;
const PARALLEL = 6; // Gentle on the sources, and on a small server
const SAVE_EVERY = 250;
const COMPLETE = 0.95; // Share that must be measured before a list is recorded
const TRY_AGAIN_AFTER = HOUR / 2;

const MIN_POSITIVE = 90; // Percent of past periods that made money
const MIN_YEARS = { months: 3, short: 3, medium: 4, long: 7 };
const MIN_AUM = 100; // Crore rupees
const TYPES_SHOWN = 5;
const PER_TYPE = 3;

const STOCK_UNIVERSE = 500; // By money traded, as in the tests
const MIN_PRICE = 10;
const STYLE_SHARE = 0.1; // The best tenth, as in the tests
const STOCKS_SHOWN = 12;
const PER_SECTOR = 3;

const MIN_ETF_TRADED = 1e6; // Rupees a day, so it can be sold again
const MIN_ETF_YEARS = 6.5; // Long enough to include the crash of March 2020

export const HORIZONS = Object.keys(HOLDING_MONTHS);
export const FALLS = [2, 10, 20, 35, 100];
export const AIMS = ['steady', 'growth', 'tax'];
export const STYLES = ['steady', 'trend', 'dividend'];

/** The lists whose results are recorded every week */
export const RECORDED = [
    { id: 'funds-steady', label: 'Funds: 1 to 3 years, falls under 10%', kind: 'funds', needs: { horizon: 'short', fall: 10, aim: 'steady' } },
    { id: 'funds-growth', label: 'Funds: over 5 years, growth, falls under 35%', kind: 'funds', needs: { horizon: 'long', fall: 35, aim: 'growth' } },
    { id: 'stocks-steady', label: 'Shares that move the least', kind: 'stocks', style: 'steady' },
    { id: 'stocks-trend', label: 'Shares near their 52-week high', kind: 'stocks', style: 'trend' },
    { id: 'stocks-dividend', label: 'Shares that pay dividends', kind: 'stocks', style: 'dividend' }
];

// These only keep up with prices, so they don't suit money that has years to grow
const CASH_LIKE = /overnight|liquid|money market|ultra short|low duration/i;
// They add their own cost to the cost of the funds inside, and only show the first
const FUND_OF_FUNDS = /\bfof\b|fund of funds?/i;
// The money can't be taken out for years, so these are only shown to people who ask for them
const LOCKED = /retirement|child/i;
const ELSS_LOCK_YEARS = 3;
const SHORTEST_YEARS = { months: 0, short: 1, medium: 3, long: 5 };

const isDebt = (category) => category === 'Debt';

const median = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    if (!sorted.length) return null;
    const middle = (sorted.length - 1) / 2;
    return Math.round(((sorted[Math.floor(middle)] + sorted[Math.ceil(middle)]) / 2) * 100) / 100;
};

/** Whether a fund or ETF would have suited these needs at any time in the last ten years */
export const fits = (metrics, { horizon, fall }) => {
    const past = metrics?.holding[horizon];
    return Boolean(past) && metrics.years >= MIN_YEARS[horizon] && metrics.fall <= fall && past.positive >= MIN_POSITIVE;
};

/** What is usual for a type, from its five oldest funds, as younger ones may not have seen a crash */
const describeType = (members, horizon) => {
    const ages = members.map(member => member.years).sort((a, b) => b - a);
    const oldest = members.filter(member => member.years >= (ages[4] ?? ages.at(-1)));
    return { fall: median(oldest.map(member => member.fall)), middle: median(oldest.flatMap(member => member.holding[horizon]?.middle ?? [])) };
};

/** Of types sorted by fall, those that earned more than every steadier one, so each step down the list adds something */
const worthTheRisk = (groups) => {
    let best = -Infinity;
    return groups.filter(({ middle }) => middle > best && ((best = middle), true));
};

/** Up to `count` items spread evenly over a list, including the first and last */
const spread = (items, count) => (items.length <= count ? items
    : Array.from({ length: count }, (_, i) => items[Math.round((i * (items.length - 1)) / (count - 1))]));

/**
 * Funds for someone's needs, grouped by type. `metrics` maps codes to measurements.
 * Past winners didn't keep winning within a type, so funds are not ranked by past returns: the
 * cheapest come first. Debt funds are ordered by how steadily they beat others, which did help.
 */
export const matchFunds = (catalog, metrics, needs, steadiness = new Map()) => {
    const { horizon, aim, amount, mode } = needs;
    const considered = catalog.filter(fund => metrics.has(fund.code) && fund.aum >= MIN_AUM
        // Bets on one part of the economy depend on timing, which nobody can promise
        && !['Sectoral', 'Thematic', 'Other', 'Others'].includes(fund.subCategory) && !FUND_OF_FUNDS.test(fund.name) && !LOCKED.test(fund.name));
    const types = new Map([...Map.groupBy(considered, fund => fund.subCategory)]
        .map(([type, members]) => [type, describeType(members.map(fund => metrics.get(fund.code)), horizon)]));
    const matches = considered.filter(fund => {
        const minimum = mode === 'once' ? fund.minOnce : fund.minSip;
        return fits(metrics.get(fund.code), needs) && types.get(fund.subCategory).fall <= needs.fall
            && !(SHORTEST_YEARS[horizon] >= 3 && CASH_LIKE.test(fund.subCategory))
            && (aim === 'tax' ? fund.subCategory === 'ELSS' && SHORTEST_YEARS[horizon] >= ELSS_LOCK_YEARS : fund.subCategory !== 'ELSS')
            && (!amount || !minimum || minimum <= amount);
    });

    const cost = (fund) => fund.expenseRatio ?? Infinity;
    const groups = [...Map.groupBy(matches, fund => fund.subCategory)].map(([type, members]) => {
        const ranked = members.sort((a, b) => (isDebt(a.category) && (steadiness.get(b.code) ?? 0) - (steadiness.get(a.code) ?? 0))
            || cost(a) - cost(b) || b.aum - a.aum);
        return {
            type, count: members.length, ...types.get(type),
            funds: ranked.slice(0, PER_TYPE).map(({ code, name, fundHouse, category, expenseRatio, aum, risk, minSip, nav }) => {
                const { years, fall, holding } = metrics.get(code);
                return { code, name, fundHouse, category, expenseRatio, aum, risk, minSip, nav, years, fall, past: holding[horizon], steadiness: steadiness.get(code) ?? null };
            })
        };
    });

    const ladder = worthTheRisk(groups.sort((a, b) => a.fall - b.fall || b.middle - a.middle));
    return {
        considered: considered.length, matched: matches.length,
        groups: aim === 'steady' ? spread(ladder, TYPES_SHOWN) : ladder.reverse().slice(0, TYPES_SHOWN)
    };
};

/** ETFs that follow something broad. Those for one sector or theme are left out, as with funds. */
const ETF_KINDS = [
    ['Overnight cash', /liquid|1d rate/i], ['Bonds', /bond|gilt|g-?sec|sdl/i], ['Gold', /gold/i], ['Silver', /silver/i],
    ['NIFTY Next 50', /next 50/i], ['Nasdaq 100', /nasdaq 100/i], ['S&P 500', /s&p 500(?! top)/i],
    ['Midcap 150', /midcap 150$|midcap 150 etf/i], ['Smallcap 250', /smallcap 250$|smallcap 250 etf/i],
    ['NIFTY 100 Low Volatility 30', /low vol/i], ['NIFTY 500', /nifty 500( etf|$)/i],
    ['NIFTY 100', /nifty 100( etf|$)/i], ['SENSEX', /sensex( etf|$)/i], ['NIFTY 50', /nifty 50( bees| etf|$)/i]
];
const kindOfEtf = (name) => ETF_KINDS.find(([, pattern]) => pattern.test(name))?.[0];

/** ETFs for someone's needs. The cheapest of each kind that trades enough to be sold easily. */
export const matchEtfs = (etfs, metrics, needs) => {
    const considered = etfs.map(etf => ({ ...etf, kind: kindOfEtf(etf.name) }))
        .filter(etf => etf.kind && etf.valueTraded >= MIN_ETF_TRADED && metrics.has(etf.symbol));
    const matches = considered.filter(etf => metrics.get(etf.symbol).years >= MIN_ETF_YEARS && fits(metrics.get(etf.symbol), needs));
    const kinds = Map.groupBy(matches, etf => etf.kind);
    const best = [...kinds.values()].map(group => group.sort((a, b) => (a.expenseRatio ?? Infinity) - (b.expenseRatio ?? Infinity) || b.valueTraded - a.valueTraded)[0]);
    return {
        considered: considered.length,
        matched: matches.length,
        etfs: best.map(({ symbol, name, kind, price, changePercent, expenseRatio }) => {
            const { years, fall, holding } = metrics.get(symbol);
            return { symbol, name, kind, price, changePercent, expenseRatio, years, fall, past: holding[needs.horizon] };
        }).sort((a, b) => (needs.aim === 'steady' ? a.fall - b.fall : b.past.middle - a.past.middle)).slice(0, 12)
    };
};

const BANKS = /bank|insurance|finance/i;

/** Shares in one style, from the 500 most traded, using today's price. */
export const matchStocks = (stocks, metrics, { style, healthy = false }) => {
    const universe = stocks
        .filter(stock => stock.price >= MIN_PRICE && stock.averageVolume)
        .sort((a, b) => b.averageVolume * b.price - a.averageVolume * a.price)
        .slice(0, STOCK_UNIVERSE)
        .filter(stock => metrics.has(stock.symbol))
        .map(stock => {
            const { deviation, high, fall } = metrics.get(stock.symbol);
            return { ...stock, deviation, fallYear: fall, belowHigh: Math.max(0, (1 - stock.price / Math.max(high, stock.price)) * 100) };
        });

    let chosen;
    if (style === 'dividend') {
        chosen = universe.filter(s => s.dividendYield >= 2.5 && s.dividendYield <= 12 && s.roe >= 12)
            .sort((a, b) => b.dividendYield - a.dividendYield);
    } else {
        const key = style === 'steady' ? 'deviation' : 'belowHigh';
        chosen = [...universe].sort((a, b) => a[key] - b[key]).slice(0, Math.round(universe.length * STYLE_SHARE));
    }
    if (healthy) {
        // Borrowing is what banks do, so debt says nothing about them
        chosen = chosen.filter(s => s.roe >= 15 && s.pe > 0 && (BANKS.test(`${s.sector} ${s.name}`) || (s.debtToEquity !== null && s.debtToEquity < 1)));
    }

    const perSector = new Map();
    const shown = chosen.filter(({ sector }) => {
        perSector.set(sector, (perSector.get(sector) || 0) + 1);
        return perSector.get(sector) <= PER_SECTOR;
    }).slice(0, STOCKS_SHOWN);
    const round = (value) => Math.round(value * 10) / 10;
    return {
        considered: universe.length,
        matched: chosen.length,
        // The rule was tested on weekly closing prices, but people know the 52-week high of all trades
        stocks: shown.map(({ symbol, name, sector, price, changePercent, marketCap, pe, roe, debtToEquity, dividendYield, deviation, belowHigh, high52, fallYear }) =>
            ({ symbol, name, sector, price, changePercent, marketCap, pe, roe, debtToEquity, dividendYield, weeklyMove: deviation, belowHigh: round(high52 ? Math.max(0, (1 - price / high52) * 100) : belowHigh), fallYear }))
    };
};

const DEMAND_LEVELS = [0, 2, 10, 50];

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
 * Measures every fund, ETF and much-traded share once a day in the background, and answers from
 * the last measurements meanwhile. `Snapshot` and `FinderList` are null without a database.
 */
export const createFinder = ({ funds, market, ipos, Snapshot = null, FinderList = null, isReady = () => true, patience = createPatience }) => {
    // Codes mapped to measurements, each with the time it was made in `at`
    const metrics = { funds: new Map(), etfs: new Map(), stocks: new Map() };
    const progress = { running: false, done: 0, total: 0 };
    let [restored, nextUpdate, steadiness] = [null, 0, new Map()];

    const updateSteadiness = async () => {
        const { value: catalog } = await funds.getCatalog();
        steadiness = consistency(catalog.filter(fund => metrics.funds.get(fund.code)?.months)
            .map(fund => ({ code: fund.code, type: fund.subCategory, months: metrics.funds.get(fund.code).months })));
    };

    const save = async (kind) => {
        if (!Snapshot) return;
        await Snapshot.findByIdAndUpdate(`finder-${kind}`, { data: Object.fromEntries(metrics[kind]), savedAt: new Date() }, { upsert: true })
            .catch(error => console.warn(`Could not save ${kind} measurements:`, error.message));
    };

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
        await updateSteadiness();
    })().catch(error => {
        restored = null;
        console.warn('Could not read the finder measurements:', error.message);
    }));

    const isOld = (item) => !item || Date.now() - item.at > MAX_AGE;

    /** Measures what is missing or old with `load`. Returns whether nearly everything is up to date now. */
    const update = async (kind, codes, load) => {
        const wanted = new Set(codes);
        for (const code of metrics[kind].keys()) if (!wanted.has(code)) metrics[kind].delete(code);
        const due = codes.filter(code => isOld(metrics[kind].get(code)));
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
        return codes.filter(code => !isOld(metrics[kind].get(code))).length >= codes.length * COMPLETE;
    };

    const refresh = async () => {
        if (progress.running) return;
        Object.assign(progress, { running: true, done: 0, total: 0 });
        try {
            await restore();
            const [{ value: catalog }, { value: stocks }, { value: etfs }] = await Promise.all([funds.getCatalog(), market.getStocks(), market.getEtfs()]);
            const traded = stocks.filter(s => s.price >= MIN_PRICE && s.averageVolume)
                .sort((a, b) => b.averageVolume * b.price - a.averageVolume * a.price).slice(0, STOCK_UNIVERSE).map(s => s.symbol);
            // Shares in a recorded list are followed even if they are hardly traded any more
            const recorded = FinderList && isReady() ? new Set(await FinderList.distinct('items.itemId')) : new Set();
            const followed = [...new Set([...traded, ...stocks.map(s => s.symbol).filter(symbol => recorded.has(symbol))])];
            const complete = [];
            complete.push(await update('stocks', followed, async (symbol) => {
                const { closes, splits } = await market.loadWeekly(symbol);
                return { ...(measureStock(closes) || { deviation: null }), splits };
            }));
            complete.push(await update('etfs', etfs.filter(etf => etf.valueTraded >= MIN_ETF_TRADED).map(etf => etf.symbol),
                async (symbol) => measure(await market.loadDaily(symbol)) || { holding: {} }));
            complete.push(await update('funds', catalog.filter(fund => fund.aum >= MIN_AUM && /^\d+$/.test(fund.code)).map(fund => fund.code),
                async (code) => {
                    const { history } = await funds.loadNavs(code);
                    // Every fund has prices, so an empty answer is a mistake and not a fact
                    if (!history.length) throw new Error('No prices received');
                    return measure(history.map(({ time, value }) => [time, value])) || { holding: {} };
                }));
            await updateSteadiness();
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

    /** Starts an update in the background when the measurements are a day old, or are missing. */
    const keepFresh = async () => {
        await restore();
        if (!progress.running && Date.now() > nextUpdate) refresh();
    };

    // Entries without enough history are kept, so they aren't measured again and again, but never match
    const usable = (kind) => new Map([...metrics[kind]].filter(([, item]) => (kind === 'stocks' ? item.deviation : item.lastDate)));

    const describe = (kind) => {
        const times = [...metrics[kind].values()].map(item => item.at);
        return {
            measuredAt: times.length ? new Date(Math.min(...times)).toISOString() : null,
            preparing: progress.running ? { done: progress.done, total: progress.total } : null
        };
    };

    const findFunds = async (needs) => {
        await keepFresh();
        const { value: catalog } = await funds.getCatalog();
        const { all, shares } = FUND_EVIDENCE.results[needs.horizon][needs.fall];
        const onlyShares = needs.aim !== 'steady' && shares !== null;
        return {
            ...matchFunds(catalog, usable('funds'), needs, steadiness),
            evidence: { ...(onlyShares ? shares : all), onlyShares, funds: FUND_EVIDENCE.funds, closedFunds: FUND_EVIDENCE.closedFunds, from: FUND_EVIDENCE.from, to: FUND_EVIDENCE.to },
            picking: PICKING_EVIDENCE,
            ...describe('funds')
        };
    };

    const findEtfs = async (needs) => {
        await keepFresh();
        const { value: etfs, fetchedAt } = await market.getEtfs();
        return { ...matchEtfs(etfs, usable('etfs'), needs), pricesAt: new Date(fetchedAt).toISOString(), ...describe('etfs') };
    };

    const findStocks = async (options) => {
        await keepFresh();
        const { value: stocks, fetchedAt } = await market.getStocks();
        return {
            ...matchStocks(stocks, usable('stocks'), options),
            evidence: STOCK_EVIDENCE[options.style] || null, everyone: STOCK_EVIDENCE.everyone, from: STOCK_EVIDENCE.from, to: STOCK_EVIDENCE.to,
            pricesAt: new Date(fetchedAt).toISOString(), ...describe('stocks')
        };
    };

    const findIpos = async () => {
        const { value, fetchedAt } = await ipos.getIpos();
        const levels = measureIpos(value.history);
        const show = (ipo) => ({ ...ipo, demand: demandLevel(levels, ipo) });
        return {
            open: value.ongoing.map(show).sort((a, b) => (b.subscription || 0) - (a.subscription || 0)),
            upcoming: value.upcoming.filter(ipo => ipo.openDate),
            // Bidding is over but trading hasn't started
            waiting: value.closed.filter(ipo => !ipo.isListed).map(show),
            levels, listed: levels.reduce((sum, level) => sum + level.count, 0),
            updatedAt: new Date(fetchedAt).toISOString()
        };
    };

    /** The items of a standard list right now, as { type, itemId, name, price } */
    const listItems = async ({ kind, needs, style }) => {
        if (kind === 'stocks') return (await findStocks({ style })).stocks.map(s => ({ type: 'stock', itemId: s.symbol, name: s.name, price: s.price }));
        return (await findFunds(needs)).groups.flatMap(group => group.funds).map(f => ({ type: 'mf', itemId: f.code, name: f.name, price: f.nav }));
    };

    /** Saves this week's standard lists once, before anyone can know how they turn out. */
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
            lists: RECORDED.map(({ id, label }) => ({
                id, label,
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

    return { findFunds, findEtfs, findStocks, findIpos, getRecord, keepFresh, refresh };
};
