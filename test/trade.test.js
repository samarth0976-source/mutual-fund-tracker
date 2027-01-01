import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { checkForecast, cleanCandles, dateOf, describeCandles, forecastNext, learnSizes, minuteOf, openingOf, settlementOf } from '../lib/candles.js';
import { blockedMoney, limitsOf, makeOrder, payoffOf, readAccount, START_MONEY, STRATEGIES, valueAccount, whyNot } from '../lib/desk.js';
import express from 'express';
import { createTradeRoutes } from '../routes/trade.js';
import { FAMOUS_DAYS } from '../src/data/famous-days.js';
import { http } from '../lib/http.js';
import { createOptionDays, pack, unpack } from '../lib/option-days.js';
import { createCache } from '../lib/cache.js';
import { createNifty } from '../lib/nifty.js';
import { chargesOf, daysLeft, estimateOption, expiryAfter, fillPrice, impliedVolatility, LOT, marketForward, priceOption, riskOf } from '../lib/options.js';
import { advance, candleAt, closePositions, findExits, finishCall, hasRealPrices, isHalted, NEW_GAME, placeOrders, priceAt, quote, readMoment, readMoney, startReplay, TICKS } from '../src/utils/replay.js';

const famousCandles = JSON.parse(fs.readFileSync(new URL('../src/data/famous-candles.json', import.meta.url))).days;
const model = JSON.parse(fs.readFileSync(new URL('../lib/models/candles.json', import.meta.url)));
const at = (date, time) => Date.parse(`${date}T${time}:00+05:30`) / 1000;
const near = (a, b, by = 0.01) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);

/** A day of made-up candles whose size is `size` points */
const makeDay = (date, size = 20, start = 25000) => Array.from({ length: 75 }, (_, i) => {
    const open = start + Math.sin(i / 5) * 40;
    return [openingOf(date) + i * 300, open, open + size / 2, open - size / 2, open + (i % 2 ? 4 : -4)];
});
const DATES = Array.from({ length: 28 }, (_, i) => `2026-11-${String(i + 1).padStart(2, '0')}`);

test('Knows the time in India', () => {
    const open = openingOf('2026-12-24');
    assert.deepEqual([minuteOf(open), dateOf(open)], [555, '2026-12-24']);
    assert.equal(cleanCandles([[open - 300, 1, 1, 1, 1], [open, 1, 2, 1, 1], [at('2026-12-24', '15:25'), 1, 1, 1, 1], [at('2026-12-24', '15:30'), 1, 1, 1, 1]]).length, 2, 'without the time before and after trading');
});

test('Forecasts bigger candles after bigger ones', () => {
    const calm = learnSizes(DATES.map(date => makeDay(date, 20)));
    const wild = learnSizes(DATES.map(date => makeDay(date, 60)));
    const quiet = forecastNext(makeDay('2026-12-01', 20).slice(0, 30), calm, model);
    const loud = forecastNext(makeDay('2026-12-01', 60).slice(0, 30), wild, model);
    assert.ok(loud.points > quiet.points * 2.5 && loud.points < quiet.points * 3.5, 'three times the size gives about three times the forecast');
    assert.ok(quiet.lowest < quiet.closeLow && quiet.closeLow < quiet.from && quiet.from < quiet.closeHigh && quiet.closeHigh < quiet.highest);
    assert.ok(quiet.chance > 0.4 && quiet.chance < 0.6, 'never sure about the direction');
    assert.equal(quiet.time, openingOf('2026-12-01') + 30 * 300);

    assert.equal(forecastNext(makeDay('2026-12-01').slice(0, 5), calm, model).chance, null, 'no direction in the first hour');
    assert.equal(forecastNext(makeDay('2026-12-01'), calm, model), null, 'nothing comes after the last candle');
    assert.equal(forecastNext(makeDay('2026-12-01').slice(0, 5), learnSizes([]), model), null);
    assert.equal(describeCandles(makeDay('2026-12-01').slice(0, 3), calm).half_hour, null);
});

test('Checks a forecast', () => {
    const forecast = { from: 100, closeLow: 98, closeHigh: 102, chance: 0.6 };
    assert.deepEqual(checkForecast(forecast, [0, 100, 101, 99, 101]), { inRange: true, isRight: true });
    assert.deepEqual(checkForecast(forecast, [0, 100, 101, 90, 95]), { inRange: false, isRight: false });
    assert.equal(checkForecast(forecast, [0, 100, 101, 99, 100]).isRight, null);
});

test('Counts trading time to an expiry', () => {
    near(daysLeft(at('2026-12-22', '09:15'), '2026-12-22'), 1);
    near(daysLeft(at('2026-12-22', '12:22'), '2026-12-22'), 0.5, 0.01);
    near(daysLeft(at('2026-12-21', '15:30'), '2026-12-22'), 1);
    near(daysLeft(at('2026-12-18', '15:30'), '2026-12-22'), 2, 0.01);
    assert.equal(daysLeft(at('2026-12-22', '15:30'), '2026-12-22'), 0);
    near(daysLeft(at('2026-12-24', '15:30'), '2026-12-29', date => date !== '2026-12-25' && ![0, 6].includes(new Date(date).getUTCDay())), 2);
    assert.equal(expiryAfter('2026-12-24'), '2026-12-29');
    assert.equal(expiryAfter('2026-12-22'), '2026-12-22');
    assert.equal(expiryAfter('2026-12-17', date => date !== '2026-12-22'), '2026-12-21', 'the day before a holiday');
});

test('Prices options sensibly', () => {
    const base = { spot: 25280, vix: 15, time: at('2026-12-21', '12:00'), expiry: '2026-12-29' };
    const price = (kind, strike, more) => estimateOption({ ...base, ...more, kind, strike }).price;
    assert.ok(price('CE', 25000) > price('CE', 25300) && price('CE', 25300) > price('CE', 26000));
    assert.ok(price('PE', 26000) > price('PE', 25300));
    assert.ok(price('CE', 25300, { vix: 25 }) > price('CE', 25300));
    assert.ok(price('CE', 25300, { time: at('2026-12-28', '12:00') }) < price('CE', 25300), 'time costs money');
    assert.equal(price('CE', 25200, { time: at('2026-12-29', '15:30') }), 80, 'only its real worth is left at expiry');
    assert.equal(price('PE', 25200, { time: at('2026-12-29', '15:30') }), 0);
    // Calls and puts of one strike must agree with each other
    const option = { forward: 25300, strike: 25100, days: 4, volatility: 0.13 };
    near(priceOption({ ...option, kind: 'CE' }).price - priceOption({ ...option, kind: 'PE' }).price, 200);
    near(priceOption({ ...option, kind: 'CE' }).delta - priceOption({ ...option, kind: 'PE' }).delta, 1, 1e-6);
    const real = estimateOption({ ...base, kind: 'CE', strike: 25300 });
    near(impliedVolatility({ ...base, kind: 'CE', strike: 25300, price: real.price }), real.volatility, 0.001);
    assert.equal(impliedVolatility({ ...base, kind: 'CE', strike: 25000, price: 1 }), null, 'an impossible price');
    // Risks must match what happens to the price when one thing changes
    const [low, high] = [-1, 1].map(step => priceOption({ ...option, kind: 'CE', forward: 25300 + step }).price);
    near((high - low) / 2, priceOption({ ...option, kind: 'CE' }).delta, 1e-4);
    near(priceOption({ ...option, kind: 'CE', days: 3.99 }).price - priceOption({ ...option, kind: 'CE' }).price, priceOption({ ...option, kind: 'CE' }).theta * 0.01, 0.01);
});

test('Charges what a broker would', () => {
    assert.ok(fillPrice(100, 'buy') > 100 && fillPrice(100, 'sell') < 100 && fillPrice(0.05, 'sell') === 0.05);
    const buy = chargesOf({ side: 'buy', price: 150, units: LOT });
    const sell = chargesOf({ side: 'sell', price: 150, units: LOT });
    near(sell - buy, 9750 * 0.0015 - 9750 * 0.00003, 0.02);
    assert.ok(buy > 23.6 && buy < 30);
});

const CALL = { kind: 'CE', strike: 25300, expiry: '2026-12-29' };
const order = (side, units, price, contract = CALL) => makeOrder({ ...contract, side, units, price, time: 1 });

test('Follows a position through buying and selling', () => {
    const orders = [order('buy', 65, 100), order('buy', 65, 120), order('sell', 65, 150)];
    const account = readAccount(orders);
    const [position] = account.open;
    assert.deepEqual([position.units, position.average, position.realised], [65, 110, 2600]);
    near(account.cash, START_MONEY - 6500 - 7800 + 9750 - account.charges);
    const valued = valueAccount(account, () => 130, 25300);
    near(valued.equity, START_MONEY + 2600 + 1300 - account.charges);
    near(valued.open[0].gain, 1300);

    // Selling more than owned opens a position the other way
    const short = readAccount([...orders, order('sell', 130, 140)]).open[0];
    assert.deepEqual([short.units, short.average, short.realised], [-65, 140, 2600 + 1950]);
    assert.equal(readAccount([order('sell', 65, 100), order('buy', 65, 80)]).realised, 1300, 'a falling price is a gain for the seller');
    assert.equal(readAccount([order('buy', 65, 100), order('sell', 65, 80)]).open.length, 0);
});

test('Only allows what someone can afford', () => {
    assert.equal(whyNot([], order('buy', 65, 100), 25300), null);
    assert.match(whyNot([], order('buy', 65 * 100, 100), 25300), /more free money/);
    assert.equal(whyNot([], order('sell', 65, 100), 25300), null);
    assert.match(whyNot([], order('sell', 65 * 20, 100), 25300), /more free money/, 'selling needs money for the worst case');
    // The other half of a spread makes selling much cheaper
    const wing = order('buy', 65 * 20, 60, { ...CALL, strike: 25500 });
    assert.equal(whyNot([wing], order('sell', 65 * 20, 100), 25300), null);
    const broke = [order('buy', 65 * 70, 100)];
    assert.equal(whyNot(broke, order('sell', 65 * 70, 1), 25300), null, 'closing is always possible');
});

test('Blocks money for the worst case', () => {
    assert.equal(blockedMoney([{ kind: 'CE', strike: 25300, units: 65 }], 25300), 0);
    near(blockedMoney([{ kind: 'CE', strike: 25300, units: -65 }], 25300), 25300 * 0.08 * 65, 1);
    near(blockedMoney([{ kind: 'CE', strike: 25300, units: -65 }, { kind: 'CE', strike: 25500, units: 65 }], 25300), 200 * 65, 1);
});

test('Shows what can be won and lost', () => {
    const call = [{ ...CALL, units: 65, average: 100 }];
    assert.deepEqual(limitsOf(call), { best: null, worst: -6500, even: [25400] });
    assert.deepEqual(limitsOf([{ ...CALL, units: -65, average: 100 }]), { best: 6500, worst: null, even: [25400] });
    const spread = [...call, { ...CALL, strike: 25500, units: -65, average: 40 }];
    assert.deepEqual(limitsOf(spread), { best: 9100, worst: -3900, even: [25360] });
    const straddle = [...call, { ...CALL, kind: 'PE', units: 65, average: 90 }];
    assert.deepEqual(limitsOf(straddle).even, [25110, 25490]);
    assert.equal(limitsOf(straddle).worst, -12350);
    const payoff = new Map(payoffOf(call, 25300));
    assert.equal(payoff.get(25300), -6500);
    assert.equal(STRATEGIES.length, 6);
});

test('Leaves out the auctions at the end of the day', () => {
    assert.equal(cleanCandles(makeDay('2026-07-31')).length, 75);
    assert.equal(cleanCandles(makeDay('2026-08-03')).length, 72, 'an auction from 3:15 pm');
    assert.equal(cleanCandles(makeDay('2026-12-07')).length, 75, 'the auction comes after 3:30 pm');
    const before = learnSizes(DATES.map(date => makeDay(date)));
    assert.equal(forecastNext(makeDay('2026-10-07').slice(0, 72), before, model), null, 'nothing to forecast after normal trading');
    assert.ok(forecastNext(makeDay('2026-12-22').slice(0, 72), before, model));
    const flat = makeDay('2026-12-22').map(([time], i) => [time, i < 69 ? 9 : 100, i < 69 ? 9 : 104, i < 69 ? 9 : 98, i < 69 ? 9 : 101]);
    near(settlementOf(flat), 101, 0.001);
});

test('Reads the level that options are priced from', () => {
    // Real prices of 28 December 2026, 10:01, two days before the end, with the index at 25,173.85
    const pairs = [[25100, 159.35, 40.25], [25200, 92.7, 75.7], [25300, 47.95, 130.3], [25400, null, 210]];
    const forward = marketForward(pairs, 25173.85);
    near(forward, 25217.65, 0.01);
    const base = { strike: 25200, spot: 25173.85, time: at('2026-12-28', '10:01'), expiry: '2026-12-29' };
    const [call, put] = [riskOf({ ...base, kind: 'CE', price: 92.7, forward }), riskOf({ ...base, kind: 'PE', price: 75.7, forward })];
    near(call.volatility, put.volatility, 0.002);
    near(call.delta - put.delta, 1, 0.01);
    assert.ok(Math.abs(riskOf({ ...base, kind: 'CE', price: 92.7 }).volatility - riskOf({ ...base, kind: 'PE', price: 75.7 }).volatility) > 0.03, 'the index alone gets it wrong');
    assert.equal(marketForward([[25200, 900, 10]], 25173.85), null, 'an old price');
    assert.equal(marketForward([[25200, null, 10]], 25173.85), null);
});

// ===== Past days =====

const past = (candles = makeDay('2026-12-22')) => ({
    date: '2026-12-22', candles, vix: candles.map(() => 14), previous: makeDay('2026-12-21'), sizes: learnSizes(DATES.map(date => makeDay(date))),
    expiries: ['2026-12-22', '2026-12-29'], calendar: ['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-28', '2026-12-29']
});
const run = (day, state, steps) => {
    for (let i = 0; i < steps; i++) state = advance(day, state, model);
    return state;
};

test('Draws a candle again without giving away how it ends', () => {
    const candle = [openingOf('2026-12-22'), 100, 110, 90, 105];
    assert.equal(priceAt(candle, 0), 100);
    assert.equal(priceAt(candle, TICKS), 105);
    const all = Array.from({ length: TICKS + 1 }, (_, i) => priceAt(candle, i));
    assert.deepEqual([Math.max(...all), Math.min(...all)], [110, 90]);
    assert.deepEqual(candleAt(candle, TICKS), candle);
    assert.equal(candleAt(candle, 0), null);
    const lowFirst = Array.from({ length: 400 }, (_, i) => priceAt([candle[0] + i * 300, 100, 110, 90, 105], TICKS / 3) < 100).filter(Boolean).length;
    assert.ok(lowFirst > 150 && lowFirst < 250, 'the low comes first about half of the time');
});

test('Lives through a day', () => {
    const day = past();
    let state = run(day, startReplay(), TICKS);
    assert.deepEqual([state.index, state.tick], [1, 0]);
    assert.equal(state.forecast.time, day.candles[1][0]);
    assert.equal(readMoment(day, state).spot, day.candles[0][4]);
    const call = { side: 'buy', kind: 'CE', strike: 25000, expiry: '2026-12-29', units: 65 };
    const before = quote(day, state, call).price;
    state = placeOrders(day, state, [call]);
    assert.ok(state.orders[0].price > before, 'a little worse than the price');
    assert.equal(state.marks.length, 1);
    state = run(day, state, TICKS * 74);
    assert.ok(state.isDone);
    assert.equal(readMoney(day, state).open.length, 0, 'everything is closed at the end of the day');
    assert.equal(state.orders.at(-1).reason, 'end of the day');
    assert.equal(state.track.length, 76);
    assert.equal(run(day, state, 5), state, 'and nothing happens after it');
    assert.match(placeOrders(day, startReplay(), [{ ...call, units: 65 * 500 }]).error, /more free money/);
    const spread = placeOrders(day, startReplay(), [{ ...call, side: 'sell', strike: 25200 }, call]);
    assert.deepEqual(spread.orders.map(item => item.side), ['buy', 'sell'], 'bought first, so selling needs less money');
    assert.equal(closePositions(day, spread, readMoney(day, spread).open).orders.length, 4);
});

test('Options that end today are worth what the index says', () => {
    const day = past();
    let state = placeOrders(day, startReplay(), [{ side: 'buy', kind: 'CE', strike: 24900, expiry: '2026-12-22', units: 65 }]);
    state = run(day, state, TICKS * 75);
    near(state.orders.at(-1).price, day.candles.at(-1)[4] - 24900, 0.3);
});

test('Keeps stop-losses and targets', () => {
    const open = [{ key: 'a', units: 65, price: 90 }, { key: 'b', units: -65, price: 90 }, { key: 'c', units: 65, price: null }];
    const reasons = (exits) => findExits(open, exits).map(({ key, side, reason }) => [key, side, reason]);
    assert.deepEqual(reasons({ a: { stop: 95 }, b: { stop: 95 }, c: { stop: 95 } }), [['a', 'sell', 'stop-loss']]);
    assert.deepEqual(reasons({ a: { target: 85 }, b: { target: 95 } }), [['a', 'sell', 'target'], ['b', 'buy', 'target']]);

    // An index that falls 40 points in every candle
    const falling = Array.from({ length: 75 }, (_, i) => [openingOf('2026-12-22') + i * 300, 25000 - i * 40, 25005 - i * 40, 24955 - i * 40, 24960 - i * 40]);
    const day = past(falling);
    const start = startReplay();
    const call = { side: 'buy', kind: 'CE', strike: 25000, expiry: '2026-12-29', units: 65 };
    const price = quote(day, start, call).price;
    const state = run(day, placeOrders(day, start, [call], { stop: price * 0.7, target: null }), TICKS * 10);
    assert.deepEqual(state.orders.map(item => item.reason), [undefined, 'stop-loss']);
    assert.ok(state.orders[1].price < price * 0.7 && state.orders[1].price > price * 0.55);
});

test('Counts calls against the model', () => {
    const forecast = { from: 100, closeLow: 90, closeHigh: 110, chance: 0.4 };
    const up = finishCall({ ...NEW_GAME, call: 'up' }, forecast, [0, 100, 110, 99, 105]);
    assert.deepEqual([up.you, up.model, up.streak, up.call], [{ right: 1, total: 1 }, { right: 0, total: 1 }, 1, null]);
    assert.equal(finishCall({ ...up, call: 'down' }, forecast, [0, 100, 110, 99, 105]).streak, 0);
    assert.deepEqual(finishCall({ ...NEW_GAME, call: 'up' }, forecast, [0, 100, 110, 99, 100]).you, NEW_GAME.you, 'no move counts for nobody');
    assert.deepEqual(finishCall(NEW_GAME, forecast, [0, 100, 110, 99, 105]).model, NEW_GAME.model, 'without a call the model gets nothing either');
    assert.deepEqual(finishCall({ ...NEW_GAME, call: 'up' }, { ...forecast, chance: null }, [0, 100, 110, 99, 105]).model, NEW_GAME.model);
});

// ===== The live market =====

/** A NIFTY service whose source has made-up candles up to `time` */
const setUp = (time, { NiftyForecast = null, stuck = false } = {}) => {
    const clock = { now: time };
    const days = [...DATES.filter(date => ![0, 6].includes(new Date(date).getUTCDay())), ...Array.from({ length: 24 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`).filter(date => ![0, 6].includes(new Date(date).getUTCDay()))];
    const all = days.flatMap(date => makeDay(date));
    const adapter = http.defaults.adapter;
    http.defaults.adapter = async (config) => {
        const reply = (data) => ({ data, status: 200, statusText: 'OK', headers: {}, config });
        const seen = all.filter(candle => candle[0] <= clock.now);
        if (config.url.includes('/chart/')) {
            const { startTimeInMillis: from, endTimeInMillis: to } = config.params;
            return reply({ candles: seen.filter(candle => candle[0] * 1000 >= from && candle[0] * 1000 <= to).map(candle => (config.url.endsWith('VIX') ? [candle[0], 14, 14, 14, 14] : candle)) });
        }
        if (config.url.includes('/latest')) return reply({ value: config.url.includes('VIX') ? 14 : 25010, close: 25000, tsInMillis: stuck ? clock.now - 3600 : clock.now });
        throw new Error(`Unexpected ${config.url}`);
    };
    return { clock, nifty: createNifty({ cache: createCache(), clock: () => clock.now, NiftyForecast }), restore: () => { http.defaults.adapter = adapter; } };
};

test('Follows the live market and forecasts the candle that forms', async () => {
    const saved = [];
    const NiftyForecast = { updateOne: async ({ time }, { $setOnInsert }) => { if (!saved.some(item => item.time === time)) saved.push({ time, ...$setOnInsert }); }, find: () => ({ sort: () => ({ lean: async () => saved }) }) };
    const { clock, nifty, restore } = setUp(at('2026-12-24', '11:01'), { NiftyForecast });
    try {
        const live = await nifty.getLive();
        assert.ok(live.isOpen);
        assert.equal(live.candles.length, 22);
        assert.equal(live.candles.at(-1)[4], 25010, 'the newest candle ends at the price now');
        assert.equal(live.forecast.time, at('2026-12-24', '11:00'));
        assert.equal(saved.length, 1, 'saved while the candle had just begun');
        assert.equal((await nifty.getRecord()).total, null, 'not counted before it has closed');

        const { dates } = await nifty.getDays();
        assert.equal(dates.at(-1), '2026-12-23', 'today is not a past day yet');
        const day = await nifty.getDay('2026-12-23');
        assert.deepEqual([day.candles.length, day.vix[0], day.expiries], [75, 14, ['2026-12-29', '2027-01-05']]);
        assert.equal(await nifty.getDay('2026-12-20'), null);
        assert.equal(await nifty.getDay('2026-11-03'), null, 'too few days before it');
        assert.equal(await nifty.getSettlement('2026-12-22'), settlementOf(makeDay('2026-12-22')));
        assert.equal(await nifty.getSettlement('2026-12-29'), null);
        clock.now = at('2026-12-24', '11:04');
    } finally {
        restore();
    }
});

test('Knows when the market is closed', async () => {
    for (const [time, options] of [[at('2026-12-26', '11:00')], [at('2026-12-24', '08:00')], [at('2026-12-24', '16:00')], [at('2026-12-24', '11:00'), { stuck: true }]]) {
        const { nifty, restore } = setUp(time, options);
        try {
            const live = await nifty.getLive();
            assert.equal(live.isOpen, false);
            assert.equal(live.forecast, null);
            assert.ok(live.candles.length > 0, 'the last session is shown');
        } finally {
            restore();
        }
    }
});

// ===== Live practice =====

test('Takes live orders, refuses bad ones, and settles options that have ended', async () => {
    const market = { isOpen: true, price: 25000, option: 100, age: 0, close: null };
    const now = () => Date.now() / 1000;
    const contracts = { C1: { id: 'C1', kind: 'CE', strike: 25000, expiry: '2026-12-29', lot: 65 }, C2: { id: 'C2', kind: 'CE', strike: 25200, expiry: '2026-12-29', lot: 65 } };
    const nifty = {
        getLive: async () => ({ isOpen: market.isOpen, price: market.price }), getSettlement: async () => market.close,
        findContract: async (id, expiry) => (Object.hasOwn(contracts, id) && contracts[id].expiry === expiry ? contracts[id] : null),
        getOptionPrice: async () => ({ price: market.option, time: now() - market.age })
    };
    let saved = [];
    const PaperOrder = {
        find: ({ userId }) => ({ sort: () => ({ lean: async () => saved.filter(order => order.userId === userId) }) }),
        insertMany: async (orders) => { saved.push(...orders.map((order, i) => ({ createdAt: new Date(), ...order, _id: saved.length + i }))); },
        deleteMany: async ({ userId }) => { saved = saved.filter(order => order.userId !== userId); }
    };
    const app = express().use(express.json()).use('/api', createTradeRoutes({
        nifty, PaperOrder, mayTrade: (user) => user.id !== 'nobody', authenticate: (req, res, next) => { req.user = { id: req.headers.user }; next(); }
    }));
    const server = app.listen(0);
    const call = async (method, user, legs) => {
        const response = await fetch(`http://127.0.0.1:${server.address().port}/api/paper${legs ? '/orders' : ''}`, { method, headers: { user, 'Content-Type': 'application/json' }, body: legs && JSON.stringify({ legs }) });
        return { status: response.status, body: await response.json() };
    };
    const leg = (id, side = 'buy', lots = 1) => ({ id, side, lots, expiry: '2026-12-29' });
    try {
        assert.equal((await call('POST', 'nobody', [leg('C1')])).status, 403);
        for (const legs of [[], [leg('C1', 'hold')], [leg('C1', 'buy', 0)], [leg('C1', 'buy', 1.5)], [leg('C1', 'buy', 51)], [null], Array(6).fill(leg('C1'))]) assert.equal((await call('POST', 'a', legs)).status, 400);
        assert.equal((await call('POST', 'a', [leg('__proto__')])).status, 404);
        market.age = 3600;
        assert.equal((await call('POST', 'a', [leg('C1')])).status, 409, 'an old price is not a fair one');
        market.age = 0;
        market.isOpen = false;
        assert.equal((await call('POST', 'a', [leg('C1')])).status, 409);
        market.isOpen = true;
        assert.equal(saved.length, 0, 'none of these left anything behind');

        const both = await Promise.all([call('POST', 'a', [leg('C1', 'buy', 45)]), call('POST', 'a', [leg('C1', 'buy', 45)])]);
        assert.deepEqual(both.map(({ status }) => status).sort(), [201, 400], 'the same money is not spent twice');
        assert.equal((await call('GET', 'b')).body.orders.length, 0, 'others see nothing of it');
        assert.equal((await call('DELETE', 'a')).status, 200);

        const spread = await call('POST', 'a', [leg('C2', 'sell'), leg('C1')]);
        assert.deepEqual(spread.body.open.map(({ units, contract }) => [contract, units]).sort(), [['C1', 65], ['C2', -65]]);
        market.close = 25120;
        const ended = (await call('GET', 'a')).body;
        assert.equal(ended.open.length, 0);
        assert.deepEqual(ended.orders.filter(order => order.isExpiry).map(order => order.price).sort((x, y) => x - y), [0, 120]);
        assert.equal((await call('GET', 'a')).body.orders.length, 4, 'settled only once');
        near(ended.gain, 120 * 65 - ended.charges - (saved.find(order => order.side === 'buy' && !order.isExpiry).price - saved.find(order => order.side === 'sell' && !order.isExpiry).price) * 65, 0.05);
    } finally {
        server.close();
    }
});

// ===== Real option prices =====

/** A stand-in for the collection, with only what is used */
const fakeOptionDays = () => {
    const docs = new Map();
    return {
        docs,
        findById: (id) => ({ lean: async () => docs.get(id) ?? null }),
        find: ({ date }) => ({ lean: async () => [...docs.values()].filter(day => (typeof date === 'string' ? day.date === date : day.date >= date.$gte)) }),
        updateOne: async ({ _id }, { $setOnInsert, $set }) => {
            const day = docs.get(_id) || { _id, ...$setOnInsert, slots: {} };
            for (const [key, value] of Object.entries($set)) day.slots[key.replace('slots.', '')] = value;
            docs.set(_id, day);
        }
    };
};

test('Packs option prices without changing them', () => {
    assert.deepEqual(unpack(pack([0.05, 101.35, 0, null, 2999.95])), [0.05, 101.35, 0, 0, 2999.95]);
    assert.equal(pack([1, 2]).length, 4);
});

test('Saves real option prices when a candle has closed', async () => {
    const OptionDay = fakeOptionDays();
    const clock = { now: at('2026-12-22', '10:00') + 8 };
    const market = { spot: 25010, price: 100, volume: 10 };
    const days = createOptionDays({
        OptionDay, isReady: () => true, clock: () => clock.now, getExpiries: async () => ['2026-12-15', '2026-12-22', '2026-12-29', '2027-01-05'],
        getContracts: async () => ({ spot: market.spot, contracts: [
            { id: 'A', kind: 'CE', strike: 25000, price: market.price, volume: market.volume }, { id: 'B', kind: 'PE', strike: 25000, price: 80, volume: 5 },
            { id: 'C', kind: 'CE', strike: 40000, price: 1, volume: 5 }
        ] })
    });
    const save = async (time, late = 8) => {
        clock.now = at('2026-12-22', time) + late;
        await days.saveNow({ vix: 14 });
    };
    await save('10:00');
    assert.deepEqual([...OptionDay.docs.keys()], ['2026-12-22:2026-12-22', '2026-12-22:2026-12-29'], 'the two that end next');
    const slotsOf = () => OptionDay.docs.get('2026-12-22:2026-12-22').slots;
    assert.deepEqual(Object.keys(slotsOf()), ['9']);
    market.price = 111;
    await save('10:01');
    await save('10:04', 40);
    assert.deepEqual(Object.keys(slotsOf()), ['9'], 'not in the middle of a candle');
    Object.assign(market, { spot: 25400, volume: 12 });
    await save('10:05');
    await save('15:30', 20);
    await save('15:35');
    assert.deepEqual(Object.keys(slotsOf()), ['9', '10', '75'], 'the last one just after trading, and none later');
    const prices = (slot) => unpack(slotsOf()[slot].prices);
    assert.deepEqual([prices(9)[30], prices(9)[91], prices(10)[30], prices(10)[91]], [100, 80, 111, 0], 'the same strikes all day, and nothing for an option that did not trade');
    assert.equal(prices(9).filter(Boolean).length, 2);
});

test('Fills gaps from the history of options that still trade', async () => {
    const OptionDay = fakeOptionDays();
    const adapter = http.defaults.adapter;
    const asked = [];
    http.defaults.adapter = async (config) => {
        asked.push(config.url.split('/').at(-1));
        const candles = ['2026-12-29', '2026-12-30'].flatMap(date => makeDay(date).filter((_, i) => i !== 5).map(([time], i) => [time, 50 + i, 0, 0, 51 + i, 9]));
        return { data: { candles }, status: 200, statusText: 'OK', headers: {}, config };
    };
    try {
        const history = new Map(['2026-12-29', '2026-12-30'].map(date => [date, { candles: makeDay(date), vix: Array(75).fill(14) }]));
        const saved = pack(Array(122).fill(7));
        await OptionDay.updateOne({ _id: '2026-12-30:2027-01-05' }, { $setOnInsert: { date: '2026-12-30', expiry: '2027-01-05', first: 23500 }, $set: { 'slots.3': { spot: 25000, vix: 14, time: 1, prices: saved } } });
        const days = createOptionDays({
            OptionDay, isReady: () => true, clock: () => at('2026-12-31', '08:00'), getExpiries: async () => ['2027-01-05'],
            getContracts: async () => ({ spot: 25000, contracts: [{ id: 'A', kind: 'CE', strike: 25000 }, { id: 'B', kind: 'PE', strike: 25000 }, { id: 'FAR', kind: 'CE', strike: 40000 }] })
        });
        const isTrading = (date) => !['2026-12-25'].includes(date) && ![0, 6].includes(new Date(date).getUTCDay());
        assert.equal(await days.fillGaps(history, isTrading), 2);
        assert.deepEqual(asked, ['A', 'B'], 'one request for each option, and none for far away ones');
        assert.equal(await days.fillGaps(history, isTrading), 0, 'once a day is enough');
        assert.deepEqual([...OptionDay.docs.keys()].sort(), ['2026-12-29:2027-01-05', '2026-12-30:2027-01-05'], 'options that have ended are gone');
        const [day] = await days.read('2026-12-30');
        assert.deepEqual([day.slots[0].CE[30], day.slots[1].CE[30], day.slots[3].CE[30], day.slots[6]], [50, 51, 7, null], 'what was saved live stays');
        assert.equal(day.slots[75].PE[30], 51 + 73);
    } finally {
        http.defaults.adapter = adapter;
    }
});

test('Uses real option prices on a past day, and says so', () => {
    const day = past();
    const option = { kind: 'CE', strike: 25000, expiry: '2026-12-29' };
    const moment = (index, tick = 0) => ({ ...startReplay(), index, tick });
    const plain = past();
    const estimate = (index, tick) => quote(plain, moment(index, tick), option).price;
    const slots = Array.from({ length: 76 }, (_, i) => {
        const { spot, vix, time } = readMoment(day, moment(i));
        return i === 20 ? null : { spot, vix, time, CE: [0, i === 11 ? 0 : estimate(i) + (i >= 12 ? 30 : 10)], PE: [0, 0] };
    });
    day.options = [{ expiry: '2026-12-29', first: 24950, slots }];
    near(quote(day, moment(10), option).price, estimate(10) + 10, 0.051);
    near(quote(day, moment(11), option).price, estimate(11) + 10, 0.051); // It didn't trade, so the difference stays
    near(quote(day, moment(11, TICKS / 2), option).price, estimate(11, TICKS / 2) + 20, 0.051); // Half way to the next
    near(quote(day, moment(20), option).price, estimate(20) + 30, 0.051);
    near(quote(day, moment(75), option).price, estimate(75) + 30, 0.051);
    assert.equal(quote(day, moment(10), { ...option, kind: 'PE' }).price, quote(plain, moment(10), { ...option, kind: 'PE' }).price, 'an estimate where there is nothing real');
    assert.deepEqual([hasRealPrices(day, '2026-12-29'), hasRealPrices(day, '2026-12-22'), hasRealPrices(plain, '2026-12-29')], [true, false, false]);
});

test('Knows when the server has to be awake', async () => {
    for (const [date, time, expected] of [['2026-12-24', '07:00', false], ['2026-12-24', '08:00', true], ['2026-12-24', '11:00', true], ['2026-12-24', '15:50', true], ['2026-12-24', '16:30', false], ['2026-12-26', '11:00', false], ['2026-12-25', '11:00', false]]) {
        const { nifty, restore } = setUp(at(date, time));
        try {
            assert.equal(await nifty.isNeeded(), expected, `${date} ${time}`);
        } finally {
            restore();
        }
    }
});

// ===== Famous days =====

test('Every famous day can be lived through', () => {
    assert.equal(new Set(FAMOUS_DAYS.map(({ date }) => date)).size, FAMOUS_DAYS.length);
    assert.deepEqual(Object.keys(famousCandles), FAMOUS_DAYS.map(({ date }) => date), 'run research/famous-days.mjs again');
    for (const { date, kind, title, before, after, source, halt } of FAMOUS_DAYS) {
        const day = famousCandles[date];
        assert.ok(!/crash|rally|record|worst|best/i.test(`${kind} ${title}`), `${date} gives nothing away`);
        assert.ok(kind && title && before.length > 60 && after.length > 60 && source[1].startsWith('https://'), date);
        assert.equal(day.candles.length, 75, date);
        assert.equal(day.vix.length, 75);
        assert.ok(day.vix.every(value => value > 9 && value < 90), date);
        assert.ok(day.candles.every(([time, open, high, low, close], i) => dateOf(time) === date && high >= Math.max(open, close) && low <= Math.min(open, close) && time === day.candles[0][0] + i * 300), date);
        assert.ok(day.expiries[0] >= date && day.expiries[1] > day.expiries[0] && day.expiries.every(expiry => day.calendar.includes(expiry)), date);
        assert.equal(day.candles.some((_, index) => isHalted(day, { index })), Boolean(halt), date);

        let state = run(day, startReplay(), TICKS);
        assert.ok(state.forecast, `${date} has forecasts`);
        const strike = Math.round(day.candles[0][4] / 50) * 50;
        state = placeOrders(day, state, [{ side: 'buy', kind: 'CE', strike, expiry: day.expiries[0], units: 65 }, { side: 'buy', kind: 'PE', strike, expiry: day.expiries[0], units: 65 }]);
        assert.equal(state.orders?.length, 2, date);
        state = run(day, state, TICKS * 75);
        assert.ok(state.isDone && state.orders.length === 4 && Number.isFinite(readMoney(day, state).gain), date);
    }
});

test('Nobody can trade while trading is stopped', () => {
    const day = famousCandles['2020-03-23'];
    const option = { side: 'buy', kind: 'PE', strike: 7900, expiry: '2020-03-26', units: 65 };
    let state = placeOrders(day, startReplay(), [option], { stop: 1, target: quote(day, startReplay(), option).price * 1.02 });
    state.exits = {};
    while (!isHalted(day, state)) state = run(day, state, 1);
    assert.equal(dateOf(day.candles[state.index][0]) && minuteOf(day.candles[state.index][0]), 10 * 60);
    assert.match(placeOrders(day, state, [option]).error, /stopped for everyone/);
    const before = state.orders.length;
    state = run(day, { ...state, exits: { [readMoney(day, state).open[0].key]: { target: 1 } } }, TICKS);
    assert.equal(state.orders.length, before, 'not even a target is kept');
    while (isHalted(day, state)) state = run(day, state, 1);
    assert.equal(minuteOf(day.candles[state.index][0]), 10 * 60 + 55);
    assert.equal(run(day, state, 1).orders.length, before + 1, 'but at once when it opens again');
});
