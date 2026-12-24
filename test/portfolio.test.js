// Portfolio calculations, checked against numbers worked out by hand. No network needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPortfolio, buildXray, mergeStatement, pointFrom, sipDates, summarize, toSeconds, toTrades, xirr } from '../lib/portfolio.js';

const DAY = 24 * 60 * 60;
const close = (actual, expected, tolerance = 0.01) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not close to ${expected}`);
const flow = (date, amount) => ({ time: toSeconds(date), amount });

// A price on every day, from `price(daysSinceStart)`
const daily = (from, to, price) => {
    const points = [];
    for (let time = toSeconds(from); time <= toSeconds(to); time += DAY) points.push({ time, value: price((time - toSeconds(from)) / DAY) });
    return points;
};

test('XIRR matches the example in the Excel documentation', () => {
    close(xirr([flow('2008-01-01', -10000), flow('2008-03-01', 2750), flow('2008-10-30', 4250), flow('2009-02-15', 3250), flow('2009-04-01', 2750)]), 37.34);
});

test('XIRR handles losses, and stays empty without enough to go on', () => {
    close(xirr([flow('2024-01-01', -1000), flow('2025-12-31', 640)]), -20);
    assert.equal(xirr([flow('2024-01-01', -1000), flow('2024-01-10', 1100)]), null);
    assert.equal(xirr([flow('2024-01-01', -1000)]), null);
    assert.equal(xirr([]), null);
});

test('a SIP on the 31st uses the last day of shorter months', () => {
    const dates = sipDates(toSeconds('2024-01-31'), toSeconds('2024-05-30')).map(time => new Date(time * 1000).toISOString().slice(0, 10));
    assert.deepEqual(dates, ['2024-01-31', '2024-02-29', '2024-03-31', '2024-04-30']);
    assert.deepEqual(sipDates(toSeconds('2024-02-01'), toSeconds('2024-01-01')), []);
});

test('a purchase on a holiday gets the next price', () => {
    const prices = [{ time: DAY, value: 1 }, { time: 4 * DAY, value: 2 }];
    assert.deepEqual([pointFrom(prices, 0).value, pointFrom(prices, DAY).value, pointFrom(prices, 2 * DAY).value, pointFrom(prices, 5 * DAY)], [1, 1, 2, null]);
});

test('SIP payments stop at the end date', () => {
    const prices = daily('2024-01-01', '2024-12-31', () => 10);
    const sip = { kind: 'sip', date: '2024-01-05', amount: 100 };
    assert.equal(toTrades([sip], prices).length, 12);
    assert.equal(toTrades([{ ...sip, endDate: '2024-03-05' }], prices).length, 3);
    assert.equal(toTrades([{ ...sip, endDate: '2024-03-04' }], prices).length, 2);
});

test('shares bought before a split are multiplied, later ones are not', () => {
    const splits = [{ time: toSeconds('2024-10-28'), ratio: 2 }];
    const buy = (date, units, price) => ({ kind: 'buy', date, units, price });
    const { units, invested } = summarize(toTrades([buy('2023-05-10', 10, 2500), buy('2024-12-01', 5, 1300)], daily('2023-01-01', '2025-01-01', () => 1300), splits));
    assert.deepEqual([units, invested], [25, 31500]);
});

test('selling uses the average cost and notices when too much is sold', () => {
    const trade = (day, units, price) => ({ time: day * DAY, units, amount: units * price });
    const result = summarize([trade(1, 10, 100), trade(2, 10, 200), trade(3, -5, 300)]);
    assert.deepEqual([result.units, result.invested, result.realised, result.oversold], [15, 2250, 750, false]);
    assert.equal(summarize([trade(1, 10, 100), trade(2, -11, 100)]).oversold, true);
    assert.deepEqual([summarize([trade(1, 10, 100), trade(2, -10, 150)]).units, summarize([trade(1, 10, 100), trade(2, -10, 150)]).realised], [0, 500]);
    // Bought and sold on one day
    const prices = daily('2024-01-01', '2024-02-01', () => 10);
    const sameDay = toTrades([{ kind: 'sell', date: '2024-01-05', units: 5, price: 11 }, { kind: 'buy', date: '2024-01-05', units: 5, price: 10 }], prices);
    assert.equal(summarize(sameDay).oversold, false);
});

const position = (entries, prices, extra = {}) => ({
    type: 'mf', itemId: '1', name: 'A', entries, prices, splits: [], info: { category: 'Equity', expenseRatio: 1 },
    quote: { price: prices.at(-1).value, changePercent: 1 }, ...extra
});

test('the totals, yearly return and chart agree with each other', () => {
    const prices = daily('2024-01-01', '2025-12-31', day => 100 * 1.1 ** (day / 365));
    const benchmark = daily('2024-01-01', '2025-12-31', day => 20000 * 1.05 ** (day / 365));
    const now = toSeconds('2025-12-31');
    const { summary, holdings, history } = buildPortfolio([position([{ kind: 'buy', date: '2024-01-01', units: 10, price: 100 }], prices)], benchmark, now);
    assert.equal(summary.invested, 1000);
    close(summary.current, 1210, 0.01);
    close(summary.gainPercent, 21);
    close(summary.xirr, 10, 0.05);
    close(summary.benchmarkXirr, 5, 0.05);
    close(summary.dayChangePercent, 1);
    close(holdings[0].averagePrice, 100);
    assert.deepEqual(history[0], [toSeconds('2024-01-01'), 1000, 1000, 1000]);
    close(history.at(-1)[1], summary.current);
});

test('sold investments leave the list but their profit stays', () => {
    const prices = daily('2024-01-01', '2025-01-01', () => 100);
    const entries = [{ kind: 'buy', date: '2024-01-01', units: 10, price: 100 }, { kind: 'sell', date: '2024-06-01', units: 10, price: 150 }];
    const { summary, holdings } = buildPortfolio([position(entries, prices)], prices, toSeconds('2025-01-01'));
    assert.deepEqual([holdings.length, summary.current, summary.realised, summary.gainPercent], [0, 0, 500, null]);
    assert.deepEqual(buildPortfolio([], []).history, []);
});

test('X-ray adds up the same company across funds and direct shares', () => {
    const holding = (extra) => ({ type: 'mf', current: 1000, expenseRatio: 1, ...extra });
    const portfolio = [holding({ itemId: '1' }), holding({ itemId: '2', expenseRatio: 0.5 }), { type: 'stock', itemId: 'INFY', name: 'Infosys', current: 2000 }];
    const share = (name, symbol, allocation) => ({ type: 'Equity', name, symbol, allocation, sector: 'Technology' });
    const xray = buildXray(portfolio, new Map([
        ['1', { holdings: [share('Infosys Ltd', 'INFY', 10), share('TCS Ltd', 'TCS', 5), { type: 'Repo', name: 'TREPS', allocation: 50 }] }],
        ['2', { holdings: [share('Infosys Limited', 'INFY', 20)] }]
    ]));
    assert.deepEqual(xray.companies.map(c => [c.symbol, c.amount, c.percent, c.sources]), [['INFY', 2300, 57.5, 3], ['TCS', 50, 1.3, 1]]);
    assert.deepEqual([xray.yearlyCost, xray.costPercent, xray.companyCount, xray.sectors[0].amount], [15, 0.75, 2, 350]);
});

test('dividends count as money received, not as a sale', () => {
    const prices = daily('2024-01-01', '2025-12-31', () => 100);
    const entries = [{ kind: 'buy', date: '2024-01-01', units: 10, price: 100 }, { kind: 'payout', date: '2025-01-01', amount: 50 }, { kind: 'buy', date: '2025-02-01', units: 1, price: 0 }];
    const { summary, holdings, history } = buildPortfolio([position(entries, prices)], prices, toSeconds('2025-12-31'));
    assert.deepEqual([holdings[0].units, summary.invested, summary.realised, summary.current], [11, 1000, 50, 1100]);
    close(summary.xirr, 7.36, 0.05);
    close(history.at(-1)[1], 1100);
});

test('yearly statements add up to the same portfolio in any order, and again when repeated', () => {
    const buy = (date, units) => ({ kind: 'buy', date, units, price: 10 });
    const sell = (date, units) => ({ kind: 'sell', date, units, price: 12 });
    const year = (y, opening, entries) => [{ opening, openingPrice: 9, entries }, { from: `${y}-01-01`, to: `${y}-12-31` }];
    const statements = [
        year(2021, 0, [buy('2021-03-05', 10), buy('2021-06-05', 5)]),
        year(2022, 15, [buy('2022-03-05', 7), sell('2022-09-01', 22)]), // Everything sold
        year(2023, 0, [buy('2023-01-01', 4)]),
        year(2024, 4, [buy('2024-01-01', 1), { kind: 'payout', date: '2024-02-01', amount: 3 }])
    ];
    const importAll = (order) => order.reduce((saved, i) => mergeStatement(statements[i][0], saved, statements[i][1]), []);
    const show = (entries) => entries.filter(e => e.units !== 0).map(e => `${e.date} ${e.kind} ${e.units ?? e.amount}${e.opening ? ' gap' : ''}`).sort();
    const units = (entries) => summarize(toTrades(entries, [])).units;

    const everything = show(statements.flatMap(([{ entries }]) => entries));
    const orders = (list) => (list.length < 2 ? [list] : list.flatMap((item, i) => orders(list.toSpliced(i, 1)).map(rest => [item, ...rest])));
    for (const order of orders([0, 1, 2, 3])) {
        assert.deepEqual(show(importAll(order)), everything, order.join());
        assert.deepEqual(show(importAll([...order, ...order])), everything, `${order.join()} twice`);
        // On the way there, the units held always match the newest statement so far
        for (let count = 1; count <= 4; count++) {
            const newest = Math.max(...order.slice(0, count));
            assert.equal(units(importAll(order.slice(0, count))), [15, 0, 4, 5][newest], order.slice(0, count).join());
        }
    }
    assert.deepEqual(show(importAll([3])), ['2024-01-01 buy 1', '2024-01-01 buy 4 gap', '2024-02-01 payout 3']);
    assert.deepEqual(show(importAll([0, 2])), ['2021-03-05 buy 10', '2021-06-05 buy 5', '2023-01-01 buy 4', '2023-01-01 sell 15 gap']);
});
