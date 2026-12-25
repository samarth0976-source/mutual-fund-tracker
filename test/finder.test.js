import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildPlan, judgeHoldings, judgeIpo, kindOfEtf, MIXES, pickEtfs, pickShares, rankFunds, splitMoney, spreadOf } from '../lib/advice.js';
import { createFinder, demandLevel, measureIpos, mondayOf } from '../lib/finder.js';
import { createPatience } from '../lib/http.js';
import { measure, worstFall } from '../lib/metrics.js';
import { checkPlan } from '../lib/plans.js';
import { lastWeek, measureWeeks, predict, rankAll, readResults, scoreShares, SHARE_EVIDENCE } from '../lib/score.js';
import { testPlan, usualMove } from '../src/utils/odds.js';

const DAY = 24 * 60 * 60;
const WEEK = 7 * DAY;
const START = Date.UTC(2016, 0, 1) / 1000;

/** Daily prices that grow by `yearly` percent, with a sudden fall after `crashAt` days */
const prices = (years, yearly, { crashAt, crash = 0 } = {}) => Array.from({ length: Math.round(years * 365.25) }, (_, i) =>
    [START + i * DAY, 100 * (1 + yearly / 100) ** (i / 365.25) * (crashAt && i >= crashAt ? 1 - crash / 100 : 1)]);

test('Measures the worst fall and past holding periods', () => {
    assert.equal(worstFall([[0, 100], [1, 80], [2, 120], [3, 90]]), 25);

    const steady = measure(prices(8, 10));
    assert.equal(steady.fall, 0);
    assert.equal(steady.holding.short.positive, 100);
    assert.ok(Math.abs(steady.holding.short.middle - 10) < 0.1);
    assert.ok(Math.abs(steady.holding.long.middle - 10) < 0.1, 'returns over several years are per year');
    assert.equal(steady.months.length, 36);

    const crashed = measure(prices(8, 10, { crashAt: 1500, crash: 40 }));
    assert.ok(Math.abs(crashed.fall - 40) < 0.1);
    assert.ok(crashed.holding.short.positive < 90 && crashed.holding.short.worst < -30);

    assert.equal(measure(prices(0.5, 10)), null, 'half a year says nothing');
    assert.equal(measure(prices(4, 10)).holding.long, undefined, 'no 5-year periods in 4 years');
});

test('Compares an IPO with past ones of similar demand', () => {
    const ipo = (type, subscription, listingGain, isListed = true) => ({ type, subscription, listingGain, isListed });
    const levels = measureIpos([ipo('SME', 60, 20), ipo('SME', 80, -10), ipo('SME', 90, 30), ipo('SME', 1, -5), ipo('Mainboard', 3, null), ipo('Mainboard', 3, 9, false)]);
    const high = demandLevel(levels, { type: 'SME', subscription: 75 });
    assert.deepEqual([high.count, high.openedHigher, high.middle, high.worst, high.best], [3, 67, 20, -10, 30]);
    assert.equal(demandLevel(levels, { type: 'Mainboard', subscription: 3 }).count, 0);
    assert.equal(demandLevel(levels, { type: 'SME', subscription: null }), null, 'no demand known yet');
});

test('Tries a target and stop-loss on past prices', () => {
    const day = (open, high, low, close, i) => [i * DAY, open, high, low, close];
    const run = (rows, plan) => testPlan(rows.map((row, i) => day(...row, i)), { target: 10, stop: 5, days: rows.length - 1, ...plan });

    assert.equal(run([[100, 100, 100, 100], [101, 111, 99, 108], [100, 100, 100, 100]]).target, 100);
    assert.equal(run([[100, 100, 100, 100], [101, 111, 94, 108], [100, 100, 100, 100]]).stop, 100, 'the stop-loss counts if both were reached in a day');
    const gap = run([[100, 100, 100, 100], [80, 82, 78, 81], [100, 100, 100, 100]]);
    assert.ok(Math.abs(gap.average + 20) < 1e-9, 'sold at the opening price after a gap');
    const quiet = run([[100, 100, 100, 100], [101, 102, 99, 101], [102, 103, 101, 102]]);
    assert.equal(quiet.neither, 100);
    assert.ok(Math.abs(quiet.average - 2) < 1e-9 && Math.abs(quiet.holding - 2) < 1e-9);
    assert.equal(run([[100, 100, 100, 100]], { days: 5 }), null);
    assert.equal(usualMove([[0, 1, 1, 1, 100], [1, 1, 1, 1, 110], [2, 1, 1, 1, 99]], 1), 10.000000000000009);
});

test('Follows a saved plan from the next trading day', () => {
    const at = (date) => Date.parse(`${date}T03:45:00Z`) / 1000;
    const plan = { date: '2026-01-05', target: 110, stop: 90 };
    const candles = [[at('2026-01-05'), 100, 120, 80, 100], [at('2026-01-06'), 100, 105, 95, 101], [at('2026-01-07'), 101, 111, 100, 110]];
    assert.deepEqual(checkPlan(plan, { candles }), { status: 'target', reachedOn: '2026-01-07' }, 'the day it was saved does not count');
    assert.equal(checkPlan(plan, { candles: candles.slice(0, 2) }).status, 'open');
    assert.equal(checkPlan(plan, { candles: [...candles.slice(0, 2), [at('2026-01-07'), 101, 111, 89, 95]] }).status, 'stop');

    // After a 2-for-1 split all prices halve, which is not a loss
    const halved = candles.slice(0, 2).map(([time, ...values]) => [time, ...values.map(value => value / 2)]);
    assert.equal(checkPlan(plan, { candles: halved, splits: [{ time: at('2026-01-20'), ratio: 2 }] }).status, 'open');
});

test('Weeks start on Monday in India', () => {
    assert.equal(mondayOf(Date.parse('2026-12-24T10:00:00Z')), '2026-12-21');
    assert.equal(mondayOf(Date.parse('2026-12-20T19:00:00Z')), '2026-12-21', 'already Monday in India');
    assert.equal(mondayOf(Date.parse('2026-12-20T10:00:00Z')), '2026-12-14');
});

const fund = (code, subCategory, extra) => ({ code, name: `Fund ${code}`, category: 'Equity', subCategory, aum: 1000, expenseRatio: 1, minSip: 500, minOnce: 5000, nav: 50, ...extra });
/** Eight funds of a type, where fund 1 does best and fund 8 worst every month */
const eight = (type, extra) => Array.from({ length: 8 }, (_, i) => fund(`${type}${i + 1}`, type, extra));
const monthsOf = (code) => Array(36).fill(2 - Number(code.at(-1)) / 10);

test('Ranks funds against others of their type', () => {
    const catalog = [...eight('Mid Cap'), fund('few1', 'Contra'), fund('Mid Cap0', 'Mid Cap', { isIndex: true }), fund('x0', 'Mid Cap', { name: 'Mid FoF' }), fund('y0', 'Mid Cap', { name: 'Retirement Fund' }), fund('z0', 'Mid Cap', { aum: 5 })];
    const ranks = rankFunds(catalog, new Map(catalog.map(({ code }) => [code, { months: monthsOf(code) }])));
    assert.equal(ranks.size, 8, 'without index funds, hidden costs, locked, tiny, or types with few funds');
    assert.deepEqual([...ranks.values()].sort((a, b) => a.place - b.place).map(rank => rank.verdict), ['buy', 'buy', 'buy', 'hold', 'hold', 'avoid', 'avoid', 'avoid']);
    const best = ranks.get('Mid Cap1');
    assert.deepEqual([best.place, best.of, best.months, best.group], [1, 8, 100, 'shares']);
    assert.ok(Math.abs(best.year - 12 * 0.35) < 0.06, 'the difference with the average fund');
});

test('Ranks like pandas does, with shared and missing places', () => {
    assert.deepEqual(rankAll([10, 30, 20, null, 20]), [0.25, 1, 0.625, null, 0.625]);
});

test('Follows decision trees, also when a fact is missing', () => {
    const tree = ['a', 0.5, 1, ['b', 0.2, 0, 1, 2], 3];
    assert.equal(predict([tree], { a: 0.9 }), 3);
    assert.equal(predict([tree, tree], { a: 0.5, b: 0.1 }), 2);
    assert.equal(predict([tree], {}), 2, 'missing `a` goes left and missing `b` goes right');
});

const END = lastWeek(Date.parse('2026-12-25T12:00:00Z'));
/** Weekly bars that rise by `growth` a week and swing by `swing` */
const bars = (growth, swing = 0.01, weeks = 60) => Array.from({ length: weeks }, (_, i) => {
    const price = 100 * (1 + growth) ** i * (1 + (i % 2 ? swing : -swing));
    return [(END - weeks + 1 + i) * WEEK - 3 * DAY, price, price, 1e6];
});

test('Reads a year of weekly prices', () => {
    assert.equal(lastWeek(Date.parse('2026-12-25T12:00:00Z')), lastWeek(Date.parse('2026-12-28T04:00:00Z')), 'Friday evening ends the week');
    assert.equal(lastWeek(Date.parse('2026-12-25T09:00:00Z')), END - 1, 'Friday afternoon does not');
    const steady = measureWeeks(bars(0.01), END);
    assert.equal(steady.changes.length, 52);
    assert.ok(steady.r52 > 0.6 && steady.vol52 > 0 && steady.high52 <= 1);
    assert.equal(measureWeeks(bars(0.01, 0.01, 40), END), null, 'too young');
    assert.equal(measureWeeks(bars(0.01), END + 5), null, 'no longer traded');
    const gap = bars(0.01).filter((_, i) => i !== 30);
    assert.equal(measureWeeks(gap, END).changes.length, 52, 'a missing week is filled in');
});

/** Results of a company that earns `profit` a quarter, and earned `before` a year ago */
const results = (profit, before, cap = 1e11) => ({
    market_cap_basic: cap, fiscal_period_end_fq: 1, fiscal_period_end_fy: 1,
    total_revenue_fq_h: [...Array(4).fill(1e10), ...Array(28).fill(9e9)], net_income_fq_h: [...Array(4).fill(profit), ...Array(28).fill(before)], ebitda_fq_h: Array(32).fill(profit * 2),
    total_assets_fy_h: [5e10, 4e10], net_income_fy_h: [profit * 4, before * 4], total_debt_fy_h: [1e9, 1e9], free_cash_flow_fy_h: [profit * 3], gross_profit_fy_h: [2e10], dps_common_stock_prim_issue_fy_h: [2]
});

test('Reads company results', () => {
    const facts = readResults(results(2e9, 1e9), 100);
    assert.equal(facts.ey, 0.08);
    assert.equal(facts.loss, 0);
    assert.ok(Math.abs(facts.gr_t - 1 / 9) < 1e-9);
    assert.equal(facts.dy, 0.02);
    assert.equal(readResults({ market_cap_basic: 1e11 }, 100).ey, undefined, 'without results there is nothing to say');
});

/** 100 companies: the first are strong, cheap and growing, the last weak, expensive and losing money */
const candidates = Array.from({ length: 100 }, (_, i) => ({
    symbol: `S${i}`, sector: `Sector ${i % 20}`, weeks: measureWeeks(bars(0.012 - i * 0.0002, 0.01 + (i % 7) * 0.001), END), results: results(4e9 - i * 5e7, 3e9)
}));

test('Rates strong and cheap shares higher than weak and expensive ones', () => {
    const shares = scoreShares(candidates);
    assert.equal(shares.length, 100);
    const place = (symbol) => shares.find(share => share.symbol === symbol).ratings.year;
    assert.ok(place('S0').score > 80 && place('S99').score < 20);
    assert.equal(place('S99').verdict, 'avoid');
    const verdicts = Object.groupBy(shares, share => share.ratings.year.verdict);
    assert.equal(verdicts.avoid.length, 20);
    assert.ok(verdicts.buy.length > 5 && verdicts.buy.length <= 20);

    const losing = scoreShares(candidates.map((c, i) => (i ? c : { ...c, results: { ...results(4e9, 3e9), net_income_fq_h: [-1, -1, 9e9, 9e9, ...Array(28).fill(3e9)] } })));
    assert.notEqual(losing.find(share => share.symbol === 'S0').ratings.year.verdict, 'buy', 'never buys what lost money twice in a year');
    assert.deepEqual(scoreShares(candidates.slice(0, 20)), [], 'too few to compare');

    const picks = pickShares(shares.map(share => ({ ...share, sector: 'One' })), 'year');
    assert.equal(picks.length, 3, 'at most three of a sector');
    assert.ok(picks[0].ratings.year.score >= picks[2].ratings.year.score);
});

test('The tested results are in order', () => {
    for (const evidence of Object.values(SHARE_EVIDENCE)) {
        for (const period of ['2020-2023', '2024-2026']) {
            assert.ok(evidence.buy.periods[period].extra > 0 && evidence.avoid.periods[period].extra < 0, 'Buy did better and Avoid worse, in both periods');
        }
    }
    for (const [name, mix] of Object.entries(MIXES.mixes)) {
        assert.equal(Object.values(mix.split).reduce((a, b) => a + b), 100, name);
        assert.ok(mix.fall <= Number(name.split('-')[1]) && mix.positive >= 95, name);
    }
});

test('Picks the cheapest broad ETF of each kind', () => {
    const etf = (symbol, name, extra) => ({ symbol, name, price: 100, expenseRatio: 0.1, valueTraded: 1e7, ...extra });
    const picked = pickEtfs([
        etf('A', 'Big Nifty 50 ETF', { expenseRatio: 0.2 }), etf('B', 'Small Nifty 50 ETF'), etf('C', 'Some Gold ETF'),
        etf('D', 'Some Nifty IT ETF'), etf('E', 'Quiet Nifty 50 ETF', { expenseRatio: 0.01, valueTraded: 100 })
    ], new Map());
    assert.deepEqual(picked.map(({ symbol, kind }) => [symbol, kind]), [['B', 'NIFTY 50'], ['C', 'Gold']]);
    assert.equal(kindOfEtf('Nippon India ETF Nifty 50 BeES'), 'NIFTY 50');
});

test('Splits money so that everything together fits the plan', () => {
    const split = { large: 50, mid: 20, gold: 10, bonds: 20, cash: 0 };
    assert.deepEqual(splitMoney(split, 1000), { large: 500, mid: 200, gold: 100, bonds: 200, cash: 0 });
    // Someone who only owns large companies gets the rest first
    const next = splitMoney(split, 1000, { large: 1000 });
    assert.equal(next.large, 0);
    assert.ok(Math.abs(next.mid - 400) < 1e-9 && Math.abs(next.gold - 200) < 1e-9 && Math.abs(next.bonds - 400) < 1e-9);
    assert.equal(Math.round(Object.values(splitMoney(split, 1000, { large: 9e6 })).reduce((a, b) => a + b)), 1000, 'always places all of the money');
});

test('Knows what an investment is made of', () => {
    assert.deepEqual(spreadOf({ type: 'mf', category: 'Equity', subCategory: 'Small Cap' }), { mid: 1 });
    assert.deepEqual(spreadOf({ type: 'mf', category: 'Equity', subCategory: 'Flexi Cap' }), { large: 1 });
    assert.deepEqual(spreadOf({ type: 'mf', category: 'Debt', subCategory: 'Liquid' }), { cash: 1 });
    assert.deepEqual(spreadOf({ type: 'etf', name: 'Nippon India ETF Gold BeES' }), { gold: 1 });
    assert.deepEqual(spreadOf({ type: 'stock', marketCap: 2e5 }), { large: 1 });
    assert.deepEqual(spreadOf({ type: 'stock', marketCap: 2e4 }), { mid: 1 });
});

const choice = (itemId, extra) => ({ type: 'mf', itemId, name: itemId, minimum: 100, ...extra });
const options = { large: [choice('index')], mid: [choice('mid1'), choice('mid2')], gold: [{ type: 'etf', itemId: 'GOLD', name: 'Gold ETF', price: 90, minimum: 90 }], bonds: [choice('bond')], cash: [choice('cash')] };
const needs = { horizon: 'long', fall: 35, aim: 'growth', amount: 10000, mode: 'sip' };
const totalOf = (plan) => plan.items.reduce((sum, item) => sum + item.amount, 0);

test('Turns needs into amounts for real products', () => {
    const plan = buildPlan({ needs, options });
    assert.equal(totalOf(plan), 10000);
    for (const item of plan.items) assert.equal(item.amount % 100, 0);
    assert.equal(plan.items.find(item => item.kind === 'large').amount, plan.mix.split.large * 100);
    assert.ok(plan.items.find(item => item.itemId === 'GOLD').units > 0);
    assert.deepEqual(plan.items.find(item => item.kind === 'mid').others.map(item => item.itemId), ['mid2']);
    assert.equal(plan.owned, null);

    const small = buildPlan({ needs: { ...needs, amount: 500 }, options });
    assert.equal(totalOf(small), 500);
    assert.ok(small.items.every(item => item.amount >= 100), 'nothing below what a fund accepts');
});

test('Uses what someone already owns', () => {
    const own = { type: 'mf', itemId: 'mine', name: 'My mid cap fund', category: 'Equity', subCategory: 'Mid Cap', current: 1000 };
    const rank = (place) => new Map([['mine', { place, of: 20, type: 'Mid Cap', verdict: 'hold' }]]);
    const midOf = (place) => buildPlan({ needs, options, holdings: [own], ranks: rank(place) }).items.find(item => item.kind === 'mid');
    assert.deepEqual([midOf(3).itemId, midOf(3).owned], ['mine', true], 'keeps a good fund');
    assert.equal(midOf(15).itemId, 'mid1', 'but not a weak one');

    const plan = buildPlan({ needs, options, holdings: [{ ...own, current: 1e6 }], ranks: rank(3) });
    assert.ok(!plan.items.some(item => item.kind === 'mid'), 'and buys no more of what there is too much of');
    assert.equal(plan.owned.mid, 100);
    assert.equal(totalOf(plan), 10000);
});

test('Buys whole shares with part of the money', () => {
    const shares = ['A', 'B', 'C', 'D', 'E', 'F'].map((symbol, i) => ({ symbol, name: symbol, marketCap: i < 2 ? 2e5 : 1e4, price: 900 + i * 300, reasons: ['Cheap'] }));
    const plan = buildPlan({ needs: { ...needs, mode: 'once', amount: 200000, fall: 100, shares: true }, options, shares });
    const bought = plan.items.filter(item => item.kind === 'shares');
    assert.equal(bought.length, 6);
    for (const item of bought) assert.equal(item.amount, item.units * item.price);
    const companies = plan.items.filter(item => ['large', 'mid', 'shares'].includes(item.kind)).reduce((sum, item) => sum + item.amount, 0);
    assert.ok(bought.reduce((sum, item) => sum + item.amount, 0) <= companies * 0.26);
    assert.ok(Math.abs(totalOf(plan) - 200000) <= 1);
    assert.ok(!buildPlan({ needs: { ...needs, mode: 'once', amount: 50000, fall: 100 }, options, shares }).items.some(item => item.kind === 'shares'), 'never one or two');
    const heavy = [{ type: 'mf', itemId: 'mine', name: 'Mine', category: 'Equity', subCategory: 'Small Cap', current: 5e6 }];
    assert.ok(!buildPlan({ needs: { ...needs, mode: 'once', amount: 200000 }, options, shares, holdings: heavy }).items.some(item => item.kind === 'shares'), 'no more small companies on top of many');
    assert.ok(!buildPlan({ needs, options, shares }).items.some(item => item.kind === 'shares'), 'not with a monthly amount');
});

test('Judges what someone holds', () => {
    const shares = new Map(scoreShares(candidates).map(share => [share.symbol, share]));
    const ranks = new Map([['good', { place: 2, of: 20, type: 'Mid Cap', verdict: 'buy' }], ['bad', { place: 20, of: 20, type: 'Mid Cap', verdict: 'avoid' }], ['ok', { place: 10, of: 20, type: 'Mid Cap', verdict: 'hold' }]]);
    const mf = (itemId, extra) => ({ type: 'mf', itemId, name: itemId, category: 'Equity', subCategory: 'Mid Cap', current: 100, ...extra });
    const best = [...shares.values()].find(share => share.ratings.year.verdict === 'buy').symbol;
    const judged = judgeHoldings([mf('good'), mf('bad'), mf('ok'), mf('tech', { subCategory: 'Sectoral' }), { type: 'stock', itemId: 'S99', current: 100 }, { type: 'stock', itemId: 'TINY', current: 10 }, { type: 'stock', itemId: best, current: 900 }], { ranks, shares });
    assert.deepEqual(judged.map(item => item.verdict), ['add', 'review', 'keep', 'unrated', 'review', 'unrated', 'keep']);
    assert.match(judged.at(-1).why, /a lot for one company/, 'more of a good share is not wise when it is most of the money');
});

test('Says whether to apply for an IPO', () => {
    const verdict = (openedHigher, count = 10, subscription = 5) => judgeIpo({ subscription, demand: { openedHigher, count } });
    assert.deepEqual([verdict(90), verdict(65), verdict(45), verdict(90, 3), verdict(90, 10, null)], ['apply', 'maybe', 'skip', 'unknown', 'wait']);
});

/** A finder with made-up funds and shares. `loadNavs` returns or throws like the real one. */
const setUp = ({ codes, loadNavs, patience }) => {
    const now = { fetchedAt: Date.now() };
    const loads = { funds: 0, stocks: 0 };
    const saved = [];
    const FinderList = {
        distinct: async () => [],
        exists: async ({ list }) => saved.some(entry => entry.list === list),
        create: async (entry) => saved.push({ ...entry, createdAt: new Date() }),
        find: () => ({ sort: () => ({ lean: async () => saved }) })
    };
    const stocks = candidates.map(({ symbol, sector }) => ({ symbol, name: symbol, sector, price: 100, averageVolume: 1000, marketCap: 1e4, pe: 10 }));
    const finder = createFinder({
        FinderList, ipos: {}, patience, week: () => END,
        funds: {
            getCatalog: async () => ({ value: codes.map((code, i) => fund(code, 'Mid Cap', { nav: 50, aum: 1000 + i })), ...now }),
            loadNavs: async (code) => {
                loads.funds++;
                return { history: await loadNavs(code) };
            }
        },
        market: {
            getStocks: async () => ({ value: stocks, ...now }), getEtfs: async () => ({ value: [], ...now }),
            loadWeekly: async (symbol) => {
                loads.stocks++;
                const i = Number(symbol.slice(1));
                return { bars: bars(0.012 - i * 0.0002, 0.01 + (i % 7) * 0.001), splits: [{ time: Date.now() / 1000 + DAY, ratio: 2 }] };
            },
            loadResults: async () => new Map(candidates.map(({ symbol, results: r }) => [symbol, r])),
            getIndices: async () => ({ value: [{ name: 'NIFTY 50', price: 200 }], ...now }),
            getStockIndex: async () => ({ bySymbol: new Map(stocks.map(stock => [stock.symbol, { price: 55 }])) })
        }
    });
    const finish = async () => {
        await finder.keepFresh();
        for (let i = 0; i < 400 && (loads.funds < codes.length || !(await finder.findFunds()).measuredAt); i++) await new Promise(resolve => setTimeout(resolve, 5));
        await new Promise(resolve => setTimeout(resolve, 20));
    };
    return { finder, loads, saved, finish };
};
const CODES = Array.from({ length: 9 }, (_, i) => String(i + 1));
const goodNavs = (code) => prices(8, 10 + Number(code)).map(([time, value]) => ({ time, value }));

test('Measures in the background, once, and records the lists', async () => {
    const { finder, loads, finish } = setUp({ codes: CODES, loadNavs: async (code) => goodNavs(code) });
    const first = await finder.findShares('year');
    assert.equal(first.counts.rated, 0);
    assert.ok(first.preparing, 'says that it is still measuring');
    await finish();

    const { buy, avoid, counts, preparing } = await finder.findShares('year');
    assert.equal(preparing, null);
    assert.equal(counts.rated, 100);
    assert.ok(buy.length > 5 && avoid.length === 10);
    const [best] = buy;
    assert.ok(best.levels.stop < best.price && best.price < best.levels.buyBelow && best.levels.buyBelow < best.levels.target);
    assert.ok(best.reasons.length > 0);
    assert.equal((await finder.findShare(best.symbol)).horizons.year.verdict, 'buy');
    assert.equal(await finder.findShare('UNKNOWN'), null);
    assert.equal((await finder.findFunds()).types[0].best[0].code, '9');
    assert.equal((await finder.findFund('1')).fund.verdict, 'avoid');
    assert.deepEqual(loads, { funds: 9, stocks: 100 }, 'measured once');

    const { lists } = await finder.getRecord();
    const weeks = (id) => lists.find(list => list.id === id).weeks;
    assert.equal(weeks('buy-year').length, 1);
    assert.ok(Math.abs(weeks('buy-year')[0].average - 10) < 1e-9, 'a 2-for-1 split is not a loss');
    assert.equal(weeks('best-funds')[0].items.length, 3);
    assert.equal(weeks('buy-year')[0].nifty, 0);
});

test('Records nothing when many funds are missing', async () => {
    const { finder, saved, finish } = setUp({
        codes: CODES,
        loadNavs: async (code) => {
            if (code === '9') throw new Error('Not reachable');
            return goodNavs(code);
        }
    });
    await finish();
    assert.equal((await finder.findFunds()).types[0].of, 8, 'still ranks what it has');
    assert.equal(saved.length, 0);
});

test('Waits and tries again when a site is too busy', async () => {
    const refuse = (status) => Object.assign(new Error(`Status ${status}`), { isAxiosError: true, response: { status, headers: {} } });
    const patience = () => createPatience({ tries: 3, waitMs: 5 });
    let refusals = 2;
    const { loads, saved, finish } = setUp({
        codes: CODES, patience,
        loadNavs: async (code) => {
            if (refusals-- > 0) throw refuse(429);
            return goodNavs(code);
        }
    });
    await finish();
    assert.equal(loads.funds, 11);
    assert.ok(saved.length > 0);

    let calls = 0;
    const always = (status) => patience()(async () => { calls++; throw refuse(status); });
    await assert.rejects(always(503));
    assert.equal(calls, 3, 'gives up in the end');
    await assert.rejects(always(404));
    assert.equal(calls, 4, 'does not repeat what will not change');
});
