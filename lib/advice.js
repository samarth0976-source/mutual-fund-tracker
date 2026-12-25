import fs from 'fs';
import { rankAll, SHARE_EVIDENCE } from './score.js';

export const MIXES = JSON.parse(fs.readFileSync(new URL('./models/mixes.json', import.meta.url)));

// ===== Funds =====

const MIN_AUM = 100; // Crore rupees
const MIN_IN_TYPE = 8;
const BEST = 3;
// They add their own cost to the cost of the funds inside, and only show the first
const FUND_OF_FUNDS = /\bfof\b|fund of funds?/i;
// The money can't be taken out for years
const LOCKED = /retirement|child/i;
const SKIPPED_TYPES = ['Sectoral', 'Thematic', 'Other', 'Others'];

export const groupOf = ({ category }) => ({ Equity: 'shares', Debt: 'bonds' }[category] || 'mixed');
const sum = (values) => values.reduce((total, value) => total + value, 0);

/**
 * Ranks funds against others of their type by the last year, the last three years and how many months
 * they did better, as tested in research/test-fund-ranking.py. `metrics` maps codes to measurements
 * from lib/metrics.js. Returns a map of codes to { type, place, of, verdict, year, threeYears, months }.
 */
export const rankFunds = (catalog, metrics) => {
    const eligible = catalog.filter(fund => fund.aum >= MIN_AUM && !fund.isIndex && !SKIPPED_TYPES.includes(fund.subCategory)
        && ['Equity', 'Hybrid', 'Debt'].includes(fund.category) && !FUND_OF_FUNDS.test(fund.name) && !LOCKED.test(fund.name) && metrics.get(fund.code)?.months);
    const ranks = new Map();
    for (const [type, members] of Map.groupBy(eligible, fund => fund.subCategory)) {
        if (members.length < MIN_IN_TYPE) continue;
        const months = members.map(fund => metrics.get(fund.code).months);
        const average = months[0].map((_, i) => sum(months.map(list => list[i])) / members.length);
        const ahead = months.map(list => list.map((value, i) => value - average[i]));
        const facts = ahead.map(list => ({ year: sum(list.slice(-12)), threeYears: sum(list) / 3, months: Math.round((list.filter(value => value > 0).length / list.length) * 100) }));
        const places = ['year', 'threeYears', 'months'].map(name => rankAll(facts.map(fact => fact[name])));
        const order = members.map((fund, i) => ({ fund, facts: facts[i], score: sum(places.map(place => place[i])) })).sort((a, b) => b.score - a.score || b.fund.aum - a.fund.aum);
        order.forEach(({ fund, facts: { year, threeYears, months: better } }, i) => ranks.set(fund.code, {
            type, group: groupOf(fund), place: i + 1, of: order.length, year: Math.round(year * 10) / 10, threeYears: Math.round(threeYears * 10) / 10, months: better,
            verdict: i < BEST ? 'buy' : i >= order.length - BEST ? 'avoid' : 'hold'
        }));
    }
    return ranks;
};

/** What the app says about a fund, as { ...fund, ...rank, past } */
export const describeFund = (fund, rank, metric) => {
    const { code, name, fundHouse, category, subCategory, expenseRatio, aum, risk, nav, minSip, minOnce, return1y, return3y, return5y } = fund;
    return { code, name, fundHouse, category, subCategory, expenseRatio, aum, risk, nav, minSip, minOnce, return1y, return3y, return5y, fall: metric?.fall ?? null, years: metric?.years ?? null, ...rank };
};

// ===== ETFs =====

/** ETFs that follow something broad. Those for one sector or theme are left out, as with funds. */
const ETF_KINDS = [
    ['Overnight cash', /liquid|1d rate/i], ['Bonds', /bond|gilt|g-?sec|sdl/i], ['Gold', /gold/i], ['Silver', /silver/i],
    ['NIFTY Next 50', /next 50/i], ['Nasdaq 100', /nasdaq 100/i], ['S&P 500', /s&p 500(?! top)/i],
    ['Midcap 150', /midcap 150$|midcap 150 etf/i], ['Smallcap 250', /smallcap 250$|smallcap 250 etf/i],
    ['NIFTY 100 Low Volatility 30', /low vol/i], ['NIFTY 500', /nifty 500( etf|$)/i],
    ['NIFTY 100', /nifty 100( etf|$)/i], ['SENSEX', /sensex( etf|$)/i], ['NIFTY 50', /nifty 50( bees| etf|$)/i]
];
const MIN_ETF_TRADED = 5e6; // Rupees a day, so it can be sold again
export const kindOfEtf = (name) => ETF_KINDS.find(([, pattern]) => pattern.test(name))?.[0] ?? null;

/** The cheapest ETF of each kind that trades enough to be bought and sold easily */
export const pickEtfs = (etfs, metrics) => {
    const usable = etfs.map(etf => ({ ...etf, kind: kindOfEtf(etf.name) })).filter(etf => etf.kind && etf.valueTraded >= MIN_ETF_TRADED
        // These pay out what they earn, so their price stands still
        && !(etf.kind === 'Overnight cash' && !(etf.return1y > 1)));
    return [...Map.groupBy(usable, etf => etf.kind).values()].map(group => {
        const [best] = group.sort((a, b) => (a.expenseRatio ?? Infinity) - (b.expenseRatio ?? Infinity) || b.valueTraded - a.valueTraded);
        const { symbol, name, kind, price, changePercent, expenseRatio, return1y, return3y } = best;
        return { symbol, name, kind, price, changePercent, expenseRatio, return1y, return3y, fall: metrics.get(symbol)?.fall ?? null };
    }).sort((a, b) => ETF_KINDS.findLastIndex(([kind]) => kind === b.kind) - ETF_KINDS.findLastIndex(([kind]) => kind === a.kind));
};

// ===== Shares =====

const percent = (value, digits = 0) => `${(Math.abs(value) * 100).toFixed(digits)}%`;
const isLender = ({ sector }) => sector === 'Finance';

/** The facts that speak for and against a share, strongest first, in plain words */
export const explainShare = (share) => {
    const { facts: f, places: p } = share;
    const ahead = (place) => `${Math.round(place * 100)}% of large shares`;
    const growth = f.profitBefore > 0 && f.profitNow > 0 ? f.profitNow / f.profitBefore - 1 : null;
    const reasons = [
        [p.r52 >= 0.7 && f.r52 > 0, p.r52, `Its price rose ${percent(f.r52)} in a year, more than ${ahead(p.r52)}`],
        [p.ey >= 0.65 && f.ey > 0, p.ey, `You pay ₹${(1 / f.ey).toFixed(0)} for each ₹1 of yearly profit, which is cheaper than ${ahead(p.ey)}`],
        [growth > 0.1 && p.ni_ttm_chg >= 0.6, p.ni_ttm_chg, `Profit grew ${percent(growth)} over the last four quarters`],
        [f.profitBefore <= 0 && f.profitNow > 0, 0.9, 'It turned a loss into a profit'],
        [p.gr_t >= 0.65 && f.gr_t > 0.05, p.gr_t - 0.05, `Sales grew ${percent(f.gr_t)} over the last four quarters`],
        [p.fcf_y >= 0.8 && f.fcf_y > 0 && !isLender(share), p.fcf_y - 0.1, 'It brings in a lot of spare cash for its price'],
        [p.debt_a <= 0.25 && !isLender(share), 0.7, 'It has little debt'],
        [p.vol52 <= 0.3, 0.9 - p.vol52, `Its price moves less than that of ${ahead(1 - p.vol52)}`],
        [p.roa >= 0.8 && !isLender(share), p.roa - 0.15, `It earns ₹${(f.roa * 100).toFixed(0)} a year on every ₹100 it owns`],
        [p.dy >= 0.85, p.dy - 0.2, `It paid ${percent(f.dy, 1)} of its price as dividends last year`]
    ];
    const risks = [
        [f.ey <= 0, 1, 'It lost money over the last four quarters'],
        [f.ey > 0 && p.ey <= 0.25, 1 - p.ey, `It is expensive: ₹${(1 / f.ey).toFixed(0)} for each ₹1 of yearly profit`],
        [growth < -0.1, 0.9, `Profit fell ${percent(growth)} over the last four quarters`],
        [f.gr_t < -0.03, 0.8, `Sales fell ${percent(f.gr_t)} over the last four quarters`],
        [f.r52 < -0.1, 1 - p.r52, `Its price fell ${percent(f.r52)} in a year`],
        [f.r52 > 0 && p.r52 >= 0.9, 0.75, 'It has already risen a lot, so good news may be in the price'],
        [f.high52 < 0.8, 0.7, `It trades ${percent(1 - f.high52)} below its best weekly close of the year`],
        [p.vol52 >= 0.7, p.vol52, `Its price swings more than that of ${ahead(p.vol52)}`],
        [p.debt_a >= 0.8 && !isLender(share), p.debt_a - 0.1, 'It has a lot of debt'],
        [f.loss === 1, 0.7, 'It lost money in one of the last four quarters'],
        [p.beta >= 0.85, 0.65, 'It tends to fall more than the market in bad times']
    ];
    const list = (items, count) => items.filter(([applies]) => applies).sort((a, b) => b[1] - a[1]).slice(0, count).map(([, , text]) => text);
    return { reasons: list(reasons, 4), risks: list(risks, 3) };
};

/** Price levels from how far this share usually moves in the time, and how often similar picks got there */
export const levelsFor = (share, price, horizon) => {
    const { weeks, levels } = SHARE_EVIDENCE[horizon];
    const move = share.facts.vol52 * Math.sqrt(weeks);
    const at = (moves) => Math.round(price * Math.max(0.05, 1 + moves * move) * 100) / 100;
    return {
        // Half a usual week above today's price. Beyond that, wait for the next list.
        buyBelow: at(share.facts.vol52 / 2 / move), target: at(levels.target), stop: at(-levels.stop),
        low: at(levels.low), middle: at(levels.middle), high: at(levels.high),
        targetPercent: Math.round(levels.target * move * 100), stopPercent: Math.round(levels.stop * move * 100)
    };
};

/** One share as the app shows it. `stock` has today's price. */
export const describeShare = (share, stock, horizon) => ({
    symbol: share.symbol, name: stock.name, sector: share.sector, price: stock.price, changePercent: stock.changePercent, marketCap: stock.marketCap, pe: stock.pe,
    ...share.ratings[horizon], strength: Math.round(share.strength * 100), value: Math.round(share.value * 100), expected: Math.round(share.ratings[horizon].expected * 100),
    levels: levelsFor(share, stock.price, horizon), ...explainShare(share)
});

/** The best shares for a horizon, with at most `perSector` from one sector */
export const pickShares = (shares, horizon, { count = 15, perSector = 3, verdict = 'buy' } = {}) => {
    const seen = new Map();
    const direction = verdict === 'avoid' ? 1 : -1;
    return shares.filter(share => share.ratings[horizon].verdict === verdict)
        .sort((a, b) => direction * (a.ratings[horizon].score - b.ratings[horizon].score) || direction * (a.strength + a.value - b.strength - b.value))
        .filter(({ sector }) => {
            seen.set(sector, (seen.get(sector) || 0) + 1);
            return seen.get(sector) <= perSector;
        }).slice(0, count);
};

// ===== IPOs =====

const ENOUGH_IPOS = 5;

/** Whether to apply for an IPO to sell it on the first day, from how others with similar demand opened */
export const judgeIpo = ({ subscription, demand }) => {
    if (!subscription) return 'wait';
    if (!demand || demand.count < ENOUGH_IPOS) return 'unknown';
    return demand.openedHigher >= 80 ? 'apply' : demand.openedHigher >= 60 ? 'maybe' : 'skip';
};

// ===== Plans =====

const KINDS = ['large', 'mid', 'gold', 'bonds', 'cash'];
const LARGE_COMPANY = 1e5; // Crore rupees

/** How an investment is spread over the kinds of a plan, as shares of one. Null if it fits none. */
export const spreadOf = ({ type, name, category, subCategory, marketCap }) => {
    if (type === 'stock') return marketCap >= LARGE_COMPANY ? { large: 1 } : { mid: 1 };
    if (type === 'etf') {
        const kind = kindOfEtf(name);
        return { Gold: { gold: 1 }, Silver: { gold: 1 }, Bonds: { bonds: 1 }, 'Overnight cash': { cash: 1 }, 'Midcap 150': { mid: 1 }, 'Smallcap 250': { mid: 1 } }[kind] || { large: 1 };
    }
    if (category === 'Debt') return /overnight|liquid|money market|ultra short|low duration/i.test(subCategory) ? { cash: 1 } : { bonds: 1 };
    if (category === 'Commodities') return { gold: 1 };
    if (category === 'Hybrid') {
        if (/arbitrage/i.test(subCategory)) return { cash: 1 };
        if (/aggressive/i.test(subCategory)) return { large: 0.7, bonds: 0.3 };
        if (/conservative/i.test(subCategory)) return { large: 0.25, bonds: 0.75 };
        if (/multi asset/i.test(subCategory)) return { large: 0.6, gold: 0.2, bonds: 0.2 };
        return { large: 0.5, bonds: 0.5 };
    }
    if (/^(mid|small) cap/i.test(subCategory)) return { mid: 1 };
    if (/large & mid/i.test(subCategory)) return { large: 0.5, mid: 0.5 };
    return category === 'Equity' ? { large: 1 } : null;
};

/** The rupees someone already has in each kind */
export const sumKinds = (holdings) => {
    const totals = Object.fromEntries(KINDS.map(kind => [kind, 0]));
    for (const holding of holdings) for (const [kind, share] of Object.entries(spreadOf(holding) || {})) totals[kind] += holding.current * share;
    return totals;
};

const MIN_PART = 0.04; // Smaller parts of the money aren't worth another investment

/**
 * Splits new money so that everything together comes closest to the plan. Returns rupees by kind.
 * What is already too large gets nothing, as selling costs tax.
 */
export const splitMoney = (split, amount, owned = {}) => {
    const total = amount + sum(Object.values(owned));
    const missing = KINDS.map(kind => Math.max(0, (split[kind] / 100) * total - (owned[kind] || 0)));
    const wanted = sum(missing) || 1;
    let parts = missing.map(value => (value / wanted) * amount);
    parts = parts.map(value => (value < amount * MIN_PART ? 0 : value));
    const left = sum(parts) || 1;
    return Object.fromEntries(KINDS.map((kind, i) => [kind, (parts[i] / left) * amount]));
};

const NEAR_THE_TOP = 0.34;
// A few shares are a gamble, so there are at least five or none
const MIN_SHARES = 5;
const MIN_PER_SHARE = 5000;
const MAX_SHARES = 8;

/**
 * Turns answers into a list of what to buy and for how much.
 * `options` has the choices for each kind: { large, mid, gold, bonds, cash }, best first, as
 * { type, itemId, name, minimum, why, price }. A fund of the same kind that someone already owns and that
 * still ranks well is used instead, so they don't end up with many funds that do the same.
 */
export const buildPlan = ({ needs, options, holdings = [], ranks = new Map(), shares: candidates = [] }) => {
    const mix = MIXES.mixes[`${needs.horizon}-${needs.fall}-${needs.aim === 'tax' ? 'growth' : needs.aim}`];
    const owned = sumKinds(holdings);
    // A monthly amount is planned as a year of payments
    const factor = needs.mode === 'sip' ? 12 : 1;
    const money = splitMoney(mix.split, needs.amount * factor, owned);
    const step = needs.amount >= 20000 ? 500 : 100;

    const items = [];
    const add = (kind, rupees, choices) => {
        const own = holdings.find(h => h.type === 'mf' && spreadOf(h)?.[kind] === 1 && !/sectoral|thematic/i.test(h.subCategory)
            && ((ranks.get(h.itemId) && ranks.get(h.itemId).place <= Math.ceil(ranks.get(h.itemId).of * NEAR_THE_TOP)) || choices.some(choice => choice.itemId === h.itemId)));
        const pick = own ? { type: 'mf', itemId: own.itemId, name: own.name, minimum: 100, owned: true, why: ranks.get(own.itemId)
            ? `You already own it, and it ranks ${ranks.get(own.itemId).place} of ${ranks.get(own.itemId).of} ${ranks.get(own.itemId).type} funds` : 'You already own it' } : choices[0];
        if (pick) items.push({ kind, ...pick, amount: rupees, others: choices.filter(choice => choice.itemId !== pick.itemId).slice(0, 2) });
    };

    // No more smaller companies for someone who already has too many
    const shares = candidates.filter(share => money.mid > 0 || share.marketCap >= LARGE_COMPANY).slice(0, MAX_SHARES);
    // Part of the money for companies can go into single shares. They need whole shares, so only with enough money.
    const forShares = needs.mode === 'once' ? (money.large + money.mid) * 0.25 : 0;
    const each = forShares / Math.max(MIN_SHARES, Math.min(shares.length, Math.floor(forShares / MIN_PER_SHARE)));
    let bought = [];
    for (const share of each >= MIN_PER_SHARE ? shares : []) {
        const units = Math.floor(each / share.price);
        if (units && (bought.length + 1) * each <= forShares + 1) bought.push({ kind: 'shares', type: 'stock', itemId: share.symbol, name: share.name, price: share.price, units, amount: units * share.price, share });
    }
    if (bought.length < MIN_SHARES) bought = [];
    const spent = sum(bought.map(item => item.amount));
    const companies = money.large + money.mid || 1;

    for (const kind of KINDS) {
        const isCompany = kind === 'large' || kind === 'mid';
        const rupees = (isCompany ? money[kind] - (money[kind] / companies) * spent : money[kind]) / factor;
        if (rupees > 0) add(kind, rupees, options[kind] || []);
    }

    // Round, and give what is too little for one investment to the largest one
    const ordered = items.sort((a, b) => b.amount - a.amount);
    const kept = ordered.filter((item, i) => i === 0 || Math.round(item.amount / step) * step >= Math.max(item.minimum || 0, step));
    for (const item of kept) {
        item.amount = item.price && item.type === 'etf' && needs.mode === 'once' ? Math.max(1, Math.round(item.amount / item.price)) * item.price : Math.round(item.amount / step) * step;
        if (item.type === 'etf') item.units = Math.max(1, Math.round(item.amount / item.price));
    }
    const rest = needs.amount - sum(kept.slice(1).map(item => item.amount)) - spent;
    if (kept.length) kept[0].amount = Math.round(rest);

    const before = sum(Object.values(owned));
    const toPercent = (values, total) => (total ? Object.fromEntries(KINDS.map(kind => [kind, Math.round((values[kind] / total) * 100)])) : null);
    return { mix, from: MIXES.from, to: MIXES.to, items: [...kept, ...bought], owned: toPercent(owned, before), ownedTotal: Math.round(before) };
};

/** What to do with each investment someone has */
export const judgeHoldings = (holdings, { ranks, shares }) => {
    const total = sum(holdings.map(h => h.current)) || 1;
    return holdings.map(({ type, itemId, name, category, subCategory, expenseRatio, current, gainPercent }) => {
        const item = { type, itemId, name, category, subCategory, current, gainPercent, weight: Math.round((current / total) * 100) };
        if (type === 'mf') {
            const rank = ranks.get(itemId);
            if (!rank) return { ...item, verdict: 'unrated', why: /sectoral|thematic/i.test(subCategory) ? 'It bets on one part of the economy, so it depends on timing. Keep it a small part.' : 'We only rank active direct growth funds with at least three years of prices.' };
            const top = rank.place <= Math.ceil(rank.of * NEAR_THE_TOP);
            const place = `Ranks ${rank.place} of ${rank.of} ${rank.type} funds`;
            return { ...item, rank, verdict: top ? 'add' : rank.verdict === 'avoid' ? 'review' : 'keep', why: top ? `${place}. A good choice for more money.`
                : rank.verdict === 'avoid' ? `${place}. Put new money elsewhere, and check the tax before you sell.` : `${place}. Fine to keep, but there are better ones for new money.` };
        }
        const share = type === 'stock' ? shares.get(itemId) : null;
        if (!share) return { ...item, verdict: 'unrated', why: type === 'etf' ? `Follows an index or metal${expenseRatio ? ` for ${expenseRatio.toFixed(2)}% a year` : ''}. It does what the market does.` : 'Too small or too little traded for us to rate.' };
        const { score, verdict } = share.ratings.year;
        const { reasons, risks } = explainShare(share);
        const large = current / total > 0.1 ? ` It is ${item.weight}% of your money, which is a lot for one company.` : '';
        return { ...item, score, verdict: { buy: large ? 'keep' : 'add', hold: 'keep', avoid: 'review' }[verdict], why: `${(verdict === 'avoid' ? risks[0] : reasons[0] || risks[0]) || 'Nothing stands out'}.${large}` };
    });
};
