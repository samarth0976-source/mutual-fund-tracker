import fs from 'fs';

/*
 * Ranks shares the way research/train-shares.py learned and tested it. The facts here must be worked
 * out exactly as they are there. `research/check-score.mjs` compares the two.
 */
const MODEL = JSON.parse(fs.readFileSync(new URL('./models/shares.json', import.meta.url)));

const DAY = 24 * 60 * 60;
const WEEK = 7 * DAY;
const HISTORY = 53; // Weeks
const UNIVERSE = 500;
const MIN_CAP = 1.5e10; // Rupees
const MIN_PRICE = 15;
const BUY = 0.8;
const AVOID = 0.2;
const TOO_WILD = 0.7;
const STRENGTH = ['m12_1', 'm6_1', 'resid'];
const VALUE = ['ey', 'sy', 'fcf_y', 'ebitda_y'];

export const SHARE_EVIDENCE = Object.fromEntries(Object.entries(MODEL.horizons).map(([name, { weeks, evidence }]) => [name, { weeks, ...evidence }]));
export const TRAINED = MODEL.trained;

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const known = (values) => values.filter(isNumber);
const sum = (values) => values.reduce((total, value) => total + value, 0);
const mean = (values) => sum(values) / values.length;
/** `less` is 1 for a sample and 0 for everything there is */
const deviation = (values, less = 1) => {
    const middle = mean(values);
    return Math.sqrt(sum(values.map(value => (value - middle) ** 2)) / (values.length - less));
};
const median = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    const middle = (sorted.length - 1) / 2;
    return (sorted[Math.floor(middle)] + sorted[Math.ceil(middle)]) / 2;
};

/** The number of the last week whose trading is over. Weeks start on Monday, and trading ends on Friday. */
export const lastWeek = (now = Date.now()) => Math.floor((now / 1000 + 3 * DAY + 60 * 60 * 60) / WEEK) - 1;

/**
 * What the price says about a share, from weekly [seconds, close, close with dividends, volume].
 * Null if too much of the last year is missing.
 */
export const measureWeeks = (bars, end = lastWeek()) => {
    const byWeek = new Map(bars.map(bar => [Math.floor((bar[0] + 3 * DAY) / WEEK), bar]));
    const first = end - HISTORY + 1;
    // A missing week keeps the price of the one before, for two weeks at most
    const at = (index, column) => {
        for (let back = 0; back <= 2; back++) {
            const value = byWeek.get(first + index - back)?.[column];
            if (value > 0) return value;
        }
        return null;
    };
    const weeks = Array.from({ length: HISTORY }, (_, i) => i);
    const price = weeks.map(i => at(i, 1));
    const total = weeks.map(i => at(i, 2) ?? at(i, 1));
    const traded = weeks.map(i => (byWeek.has(first + i) ? price[i] * (byWeek.get(first + i)[3] || 0) : null));
    const last = HISTORY - 1;
    if (!price[last] || !price[0]) return null;

    const changes = weeks.slice(1).map(i => (total[i] && total[i - 1] ? total[i] / total[i - 1] - 1 : null))
        // Larger moves are splits that weren't adjusted for
        .map(change => (change !== null && change < 1 && change > -0.6 ? Number(change.toFixed(6)) : null));
    const valid = known(changes);
    if (valid.length < 48) return null;
    const since = (from, to) => (total[from] && total[to] ? total[to] / total[from] - 1 : null);
    const average = (values) => mean(known(values));
    return {
        week: end, price: price[last], changes,
        traded: median(known(traded.slice(-26))),
        m12_1: since(last - 52, last - 4), m6_1: since(last - 26, last - 4), r52: since(last - 52, last), r4: since(last - 4, last),
        high52: price[last] / Math.max(...known(price.slice(-52))),
        ma40: total[last] / average(total.slice(-40)) - 1,
        vol52: deviation(valid),
        down: Math.sqrt(mean(valid.map(change => Math.min(change, 0) ** 2))),
        consist: valid.filter(change => change > 0).length / valid.length,
        volu: Math.log((average(traded.slice(-4)) + 1) / (average(traded.slice(-26)) + 1))
    };
};

const ratio = (a, b) => (isNumber(a) && b ? a / b : null);
const minus = (a, b) => (isNumber(a) && isNumber(b) ? a - b : null);

/** What the latest results say, against what the company costs. `results` has the columns of RESULT_COLUMNS in lib/market.js. */
export const readResults = (results, price) => {
    const list = (name, length) => Array.from({ length }, (_, i) => (isNumber(results[name]?.[i]) ? results[name][i] : null));
    const cap = results.market_cap_basic;
    const facts = {};
    const [sales, profit, ebitda] = ['total_revenue', 'net_income', 'ebitda'].map(name => list(`${name}_fq_h`, 32));
    if (results.fiscal_period_end_fq && [...sales.slice(0, 8), ...profit.slice(0, 8)].every(isNumber)) {
        const year = (values, from) => sum(values.slice(from, from + 4));
        const [t0, t1, s0, s1] = [year(profit, 0), year(profit, 4), year(sales, 0), year(sales, 4)];
        const growth = (i) => ratio(sales[i] - sales[i + 4], Math.abs(sales[i + 4]));
        Object.assign(facts, {
            ey: t0 / cap, sy: s0 / cap, gr_q: growth(0), gr_t: ratio(s0 - s1, Math.abs(s1)), accel: minus(growth(0), growth(1)),
            ni_chg: (profit[0] - profit[4]) / cap, ni_ttm_chg: (t0 - t1) / cap, margin_chg: s0 && s1 ? t0 / s0 - t1 / s1 : null,
            loss: profit.slice(0, 4).filter(value => value < 0).length,
            profitNow: t0, profitBefore: t1
        });
        const steps = Array.from({ length: 8 }, (_, i) => minus(profit[i], profit[i + 4]));
        if (known(steps).length >= 6) facts.sue = steps[0] / (deviation(known(steps), 0) + 1e-9);
        if (ebitda.slice(0, 4).every(isNumber)) facts.ebitda_y = year(ebitda, 0) / cap;
    }
    const [assets, earned, debt, cash, gross, dividend] = ['total_assets', 'net_income', 'total_debt', 'free_cash_flow', 'gross_profit', 'dps_common_stock_prim_issue']
        .map(name => list(`${name}_fy_h`, 2));
    if (results.fiscal_period_end_fy && assets[0]) {
        Object.assign(facts, {
            roa: ratio(earned[0], assets[0]), debt_a: ratio(debt[0], assets[0]), gp_a: ratio(gross[0], assets[0]), fcf_y: ratio(cash[0], cap),
            asset_gr: minus(ratio(assets[0], assets[1]), 1), dy: ratio(dividend[0], price)
        });
    }
    return facts;
};

/** Where each value stands among the others, from just over 0 to 1. Equal values share a place, and missing ones have none. */
export const rankAll = (values) => {
    const order = values.map((value, i) => [value, i]).filter(([value]) => isNumber(value)).sort((a, b) => a[0] - b[0]);
    const places = values.map(() => null);
    for (let from = 0; from < order.length;) {
        let to = from;
        while (to + 1 < order.length && order[to + 1][0] === order[from][0]) to++;
        for (let i = from; i <= to; i++) places[order[i][1]] = ((from + to) / 2 + 1) / order.length;
        from = to + 1;
    }
    return places;
};

/** Follows one decision tree: [fact, limit, whether a missing fact goes left, left, right] */
const follow = (node, facts) => {
    while (Array.isArray(node)) {
        const [name, limit, missingLeft, left, right] = node;
        const value = facts[name];
        node = (value === null || value === undefined ? missingLeft : value <= limit) ? left : right;
    }
    return node;
};
export const predict = (trees, facts) => sum(trees.map(tree => follow(tree, facts)));

/**
 * Scores shares against each other. Takes [{ symbol, sector, weeks: from measureWeeks, results }] and
 * returns those that qualify, with their facts, the place of each fact, and a score and verdict for
 * each horizon.
 */
export const scoreShares = (candidates) => {
    const shares = candidates
        .filter(({ weeks, results }) => weeks && results?.market_cap_basic > MIN_CAP && weeks.price >= MIN_PRICE)
        .sort((a, b) => b.weeks.traded - a.weeks.traded)
        .slice(0, UNIVERSE)
        .map(({ symbol, sector, weeks: { changes, week, price, ...weeks }, results }) => ({
            symbol, sector: sector || '?', changes, week, price, facts: { ...weeks, ...readResults(results, price), mcap: Math.log(results.market_cap_basic) }
        }));
    if (shares.length < 50) return [];

    // What the share did beyond moving with the market
    const market = shares[0].changes.map((_, i) => mean(known(shares.map(share => share.changes[i]))));
    const spread = deviation(market) ** 2;
    for (const { changes, facts } of shares) {
        const pairs = changes.map((change, i) => [change, market[i]]).filter(([change]) => change !== null);
        const [own, all] = [mean(pairs.map(pair => pair[0])), mean(pairs.map(pair => pair[1]))];
        facts.beta = sum(pairs.map(([a, b]) => (a - own) * (b - all))) / (pairs.length - 1) / spread;
        const rest = changes.map((change, i) => (change === null ? null : change - facts.beta * market[i]));
        facts.resid = sum(known(rest.slice(0, -4))) / (deviation(known(rest)) + 1e-9);
    }
    for (const members of Map.groupBy(shares, share => share.sector).values()) {
        const strength = known(members.map(share => share.facts.m6_1));
        for (const { facts } of members) facts.sec_mom = strength.length ? mean(strength) : null;
    }

    const names = Object.keys(Object.assign({}, ...shares.map(share => share.facts)));
    const places = Object.fromEntries(names.map(name => [name, rankAll(shares.map(share => share.facts[name]))]));
    const placeOf = (i) => Object.fromEntries(names.map(name => [name, places[name][i]]));
    const combine = (facts) => rankAll(shares.map((_, i) => mean(facts.map(name => places[name]?.[i] ?? 0.5))));
    const [strength, value] = [combine(STRENGTH), combine(VALUE)];

    const scores = Object.fromEntries(Object.entries(MODEL.horizons).map(([name, { trees }]) => {
        const expected = rankAll(shares.map((_, i) => predict(trees, placeOf(i))));
        return [name, { expected, score: rankAll(shares.map((_, i) => strength[i] + value[i] + expected[i])) }];
    }));
    return shares.map(({ symbol, sector, week, price, facts }, i) => {
        const isSafe = !(facts.ey <= 0) && !(facts.loss > 1) && places.vol52[i] <= TOO_WILD;
        return {
            symbol, sector, week, price, facts, places: placeOf(i), strength: strength[i], value: value[i], isSafe,
            ratings: Object.fromEntries(Object.entries(scores).map(([name, { expected, score }]) => [name, {
                score: Math.round(score[i] * 100), expected: expected[i],
                verdict: score[i] <= AVOID ? 'avoid' : score[i] > BUY && isSafe ? 'buy' : 'hold'
            }]))
        };
    });
};
