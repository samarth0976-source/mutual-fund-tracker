import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFinder, demandLevel, fits, matchEtfs, matchFunds, matchStocks, measureIpos, mondayOf } from '../lib/finder.js';
import { createPatience } from '../lib/http.js';
import { consistency, measure, measureStock, worstFall } from '../lib/metrics.js';
import { checkPlan } from '../lib/plans.js';
import { testPlan, usualMove } from '../src/utils/odds.js';

const DAY = 24 * 60 * 60;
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

test('Counts how often a fund beat its type', () => {
    const months = (value) => Array(36).fill(value);
    const result = consistency([{ code: 'a', type: 'X', months: months(2) }, { code: 'b', type: 'X', months: months(1) }, { code: 'c', type: 'X', months: null }]);
    assert.deepEqual([...result], [['a', 100], ['b', 0]]);
});

const fund = (code, subCategory, extra) => ({ code, name: `Fund ${code}`, category: 'Equity', subCategory, aum: 1000, expenseRatio: 1, minSip: 500, minOnce: 5000, ...extra });
const metric = (years, fall, middle, positive = 95) => {
    const past = { positive, worst: -5, low: 1, middle, high: 20 };
    return { years, fall, holding: { short: past, medium: past, long: past } };
};
const needs = { horizon: 'long', fall: 35, aim: 'growth', amount: null, mode: 'sip' };
const typesOf = (result) => result.groups.map(group => group.type);

test('Only shows funds whose past fits the needs', () => {
    assert.ok(fits(metric(8, 20, 10), needs));
    assert.ok(!fits(metric(8, 36, 10), needs), 'fell too far');
    assert.ok(!fits(metric(8, 20, 10, 89), needs), 'lost money too often');
    assert.ok(!fits(metric(6, 20, 10), needs), 'too young');
    assert.ok(!fits(undefined, needs));

    const catalog = [
        fund('1', 'Hybrid', { expenseRatio: 0.9 }), fund('2', 'Hybrid', { expenseRatio: 0.3 }), fund('3', 'Hybrid', { minSip: 5000 }),
        fund('4', 'Sectoral'), fund('5', 'Hybrid', { name: 'Many Assets FoF' }), fund('6', 'Hybrid', { aum: 10 }),
        fund('7', 'ELSS'), fund('8', 'Liquid', { category: 'Debt' }), fund('9', 'Hybrid', { name: 'My Retirement Fund' }), fund('10', 'Hybrid')
    ];
    const metrics = new Map(catalog.slice(0, 9).map(({ code }) => [code, metric(8, 20, 12)]));
    const codes = (options) => matchFunds(catalog, metrics, { ...needs, ...options }).groups.flatMap(group => group.funds.map(f => f.code));

    assert.deepEqual(codes(), ['2', '1', '3'], 'the cheapest first, without bets, hidden costs, tiny, locked or unmeasured funds');
    assert.deepEqual(codes({ amount: 1000 }), ['2', '1'], 'fits the amount');
    assert.deepEqual(codes({ aim: 'tax' }), ['7']);
    assert.deepEqual(codes({ aim: 'tax', horizon: 'short' }), [], 'tax savers are locked for three years');
});

test('Young funds are judged by the older ones of their type', () => {
    const catalog = ['1', '2', '3', '4', '5', '6'].map(code => fund(code, 'Small Cap'));
    const metrics = new Map(catalog.map(({ code }, i) => [code, i < 5 ? metric(10, 50, 20) : metric(7.5, 20, 25)]));
    assert.equal(matchFunds(catalog, metrics, needs).matched, 0);
    const open = matchFunds(catalog, metrics, { ...needs, fall: 100 });
    assert.equal(open.matched, 6);
    assert.deepEqual([open.groups[0].fall, open.groups[0].middle], [50, 20]);
});

test('Every type shown is worth its extra risk', () => {
    const catalog = [fund('1', 'Calm'), fund('2', 'Middle'), fund('3', 'Pointless'), fund('4', 'Wild')];
    const metrics = new Map([['1', metric(8, 5, 7)], ['2', metric(8, 15, 10)], ['3', metric(8, 20, 9)], ['4', metric(8, 30, 14)]]);
    assert.deepEqual(typesOf(matchFunds(catalog, metrics, { ...needs, aim: 'steady' })), ['Calm', 'Middle', 'Wild']);
    assert.deepEqual(typesOf(matchFunds(catalog, metrics, needs)), ['Wild', 'Middle', 'Calm']);
});

test('Shows the cheapest broad ETF of each kind', () => {
    const etf = (symbol, name, extra) => ({ symbol, name, price: 100, expenseRatio: 0.1, valueTraded: 1e7, ...extra });
    const etfs = [
        etf('A', 'Big Nifty 50 ETF', { expenseRatio: 0.2 }), etf('B', 'Small Nifty 50 ETF'), etf('C', 'Some Gold ETF'),
        etf('D', 'Some Nifty IT ETF'), etf('E', 'Quiet Nifty 50 ETF', { expenseRatio: 0.01, valueTraded: 100 })
    ];
    const result = matchEtfs(etfs, new Map(etfs.map(({ symbol }) => [symbol, metric(8, 30, 12)])), needs);
    assert.deepEqual(result.etfs.map(({ symbol, kind }) => [symbol, kind]), [['B', 'NIFTY 50'], ['C', 'Gold']]);
});

test('Picks shares by style from the most traded', () => {
    const stocks = Array.from({ length: 40 }, (_, i) => ({
        symbol: `S${i}`, name: `Share ${i}`, sector: i < 4 ? 'Tech' : `Sector ${i}`, price: 100, averageVolume: 1000 - i,
        roe: 20, pe: 20, debtToEquity: i === 1 ? 3 : 0.2, dividendYield: i < 3 ? 3 + i : 0
    }));
    const metrics = new Map(stocks.map(({ symbol }, i) => [symbol, { deviation: 1 + i / 10, high: 100 + i, fall: 10 }]));
    const symbols = (options) => matchStocks(stocks, metrics, options).stocks.map(stock => stock.symbol);

    assert.deepEqual(symbols({ style: 'steady' }), ['S0', 'S1', 'S2'], 'the steadiest tenth, at most three of a sector');
    assert.deepEqual(symbols({ style: 'steady', healthy: true }), ['S0', 'S2', 'S3'], 'without the one in debt');
    assert.equal(matchStocks(stocks, metrics, { style: 'trend' }).stocks[0].belowHigh, 0);
    assert.deepEqual(symbols({ style: 'dividend' }), ['S2', 'S1', 'S0']);
});

test('Ignores shares with missing weeks or splits', () => {
    const year = Array.from({ length: 60 }, (_, i) => 100 + (i % 2));
    assert.ok(measureStock(year).deviation > 0);
    assert.equal(measureStock(year.slice(0, 40)), null);
    assert.equal(measureStock([...year.slice(0, 50), ...year.slice(50).map(price => price / 5)]), null);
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

/** A finder with made-up funds and one share. `loadNavs` returns or throws like the real one. */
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
    const stock = { symbol: 'S', name: 'Share', sector: 'Tech', price: 100, averageVolume: 1000, roe: 20, pe: 10, debtToEquity: 0, dividendYield: 4 };
    const finder = createFinder({
        FinderList, ipos: {}, patience,
        funds: {
            getCatalog: async () => ({ value: codes.map(code => fund(code, 'Hybrid', { nav: 50 })), ...now }),
            loadNavs: async (code) => {
                loads.funds++;
                return { history: await loadNavs(code) };
            }
        },
        market: {
            getStocks: async () => ({ value: [stock], ...now }), getEtfs: async () => ({ value: [], ...now }),
            loadWeekly: async () => {
                loads.stocks++;
                return { closes: Array.from({ length: 60 }, (_, i) => 100 + (i % 2)), splits: [{ time: Date.now() / 1000 + DAY, ratio: 2 }] };
            },
            getIndices: async () => ({ value: [{ name: 'NIFTY 50', price: 200 }], ...now }),
            getStockIndex: async () => ({ bySymbol: new Map([['S', { price: 55 }]]) })
        }
    });
    const finish = async () => {
        while ((await finder.findFunds(needs)).preparing) await new Promise(resolve => setTimeout(resolve, 5));
    };
    return { finder, loads, saved, finish };
};
const goodNavs = prices(8, 10).map(([time, value]) => ({ time, value }));

test('Measures in the background, once, and records the lists', async () => {
    const { finder, loads, finish } = setUp({ codes: ['1', '2'], loadNavs: async () => goodNavs });
    const first = await finder.findFunds(needs);
    assert.equal(first.matched, 0);
    assert.ok(first.preparing, 'says that it is still measuring');
    await finish();

    const after = await finder.findFunds(needs);
    assert.equal(after.groups[0].funds.length, 2);
    assert.ok(after.evidence.madeMoney > 90 && after.evidence.onlyShares);
    assert.deepEqual(loads, { funds: 2, stocks: 1 }, 'measured once');

    const { lists } = await finder.getRecord();
    const dividends = lists.find(list => list.id === 'stocks-dividend').weeks;
    assert.equal(dividends.length, 1);
    assert.ok(Math.abs(dividends[0].average - 10) < 1e-9, 'a 2-for-1 split is not a loss');
    assert.equal(dividends[0].nifty, 0);
});

test('Records nothing when many funds are missing', async () => {
    const { finder, saved, finish } = setUp({
        codes: ['1', '2'],
        loadNavs: async (code) => {
            if (code === '2') throw new Error('Not reachable');
            return goodNavs;
        }
    });
    await finder.findFunds(needs);
    await finish();
    assert.equal((await finder.findFunds(needs)).matched, 1, 'still shows what it has');
    assert.equal(saved.length, 0);
});

test('Waits and tries again when a site is too busy', async () => {
    const refuse = (status) => Object.assign(new Error(`Status ${status}`), { isAxiosError: true, response: { status, headers: {} } });
    const patience = () => createPatience({ tries: 3, waitMs: 5 });
    let refusals = 2;
    const { finder, loads, saved, finish } = setUp({
        codes: ['1'], patience,
        loadNavs: async () => {
            if (refusals-- > 0) throw refuse(429);
            return goodNavs;
        }
    });
    await finder.findFunds(needs);
    await finish();
    assert.equal(loads.funds, 3);
    assert.ok(saved.length > 0);

    let calls = 0;
    const always = (status) => patience()(async () => { calls++; throw refuse(status); });
    await assert.rejects(always(503));
    assert.equal(calls, 3, 'gives up in the end');
    await assert.rejects(always(404));
    assert.equal(calls, 4, 'does not repeat what will not change');
});
