// The coach of the Trade lab: trades from orders, habits, and what the server accepts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { cleanSession } from '../routes/practice.js';
import { ENOUGH, findHabits, findTrades, isOpenEnded, nameTrade, reviewDay, summarize } from '../src/utils/coach.js';
import { advance, closePositions, describeSession, placeOrders, readMoney, startReplay, TICKS } from '../src/utils/replay.js';

const model = JSON.parse(fs.readFileSync(new URL('../lib/models/candles.json', import.meta.url)));
const day = JSON.parse(fs.readFileSync(new URL('../src/data/famous-candles.json', import.meta.url))).days['2019-09-20'];
const near = (a, b, by) => assert.ok(Math.abs(a - b) <= by, `${a} is not near ${b}`);
const order = (side, units, price, { strike = 100, kind = 'CE', batch = 0, charges = 0, time = 0, ...more } = {}) => ({ side, units, price, strike, kind, expiry: '2026-01-06', batch, charges, time, ...more });

test('Finds trades in orders', () => {
    const [one] = findTrades([order('buy', 65, 100, { charges: 10, stop: true }), order('sell', 65, 120, { batch: 1, charges: 20, time: 300, reason: 'target' })]);
    assert.deepEqual([one.gain, one.charges, one.paid, one.stop, one.target, one.reason, one.legs], [65 * 20 - 30, 30, 6500, true, false, 'target', [{ side: 'buy', kind: 'CE', strike: 100, units: 65 }]]);

    const spread = findTrades([order('buy', 65, 100), order('sell', 65, 40, { strike: 200 }), order('sell', 65, 90, { batch: 2 }), order('buy', 65, 30, { strike: 200, batch: 2 })]);
    assert.equal(spread.length, 1, 'legs that were opened together are one trade');
    assert.deepEqual([spread[0].gain, spread[0].paid, spread[0].legs.length, isOpenEnded(spread[0])], [0, 65 * 60, 2, false]);

    const more = findTrades([order('buy', 65, 100), order('buy', 65, 80, { batch: 1 }), order('sell', 130, 95, { batch: 2 })]);
    assert.deepEqual([more.length, more[0].gain, more[0].legs[0].units], [1, 65 * 10, 130], 'buying more belongs to the same trade');

    const again = findTrades([order('buy', 65, 100), order('sell', 65, 90, { batch: 1 }), order('buy', 65, 80, { batch: 2 }), order('sell', 65, 100, { batch: 3 })]);
    assert.deepEqual(again.map(trade => trade.gain), [-650, 1300]);

    const flip = findTrades([order('buy', 65, 100), order('sell', 130, 110, { batch: 1, charges: 20 }), order('buy', 65, 100, { batch: 2 })]);
    assert.deepEqual(flip.map(trade => [trade.gain, trade.legs[0].side]), [[640, 'buy'], [640, 'sell']], 'selling too much opens a second trade');
    assert.ok(isOpenEnded(flip[1]));
    assert.deepEqual(findTrades([]), []);
});

test('Describes a finished day, and its trades add up to its result', () => {
    const run = (state, steps) => { for (let i = 0; i < steps; i++) state = advance(day, state, model); return state; };
    let state = run(startReplay(), TICKS);
    const option = { kind: 'CE', strike: 10750, expiry: day.expiries[0], units: 65 };
    state = placeOrders(day, state, [{ ...option, side: 'buy' }], { stop: 1, target: null });
    state = run(state, TICKS * 20);
    state = closePositions(day, state, readMoney(day, state).open);
    state = placeOrders(day, state, [{ ...option, kind: 'PE', side: 'buy' }, { ...option, kind: 'PE', strike: 10650, side: 'sell' }]);
    state = run(state, TICKS * 75);
    const session = describeSession(day, state);
    assert.equal(session.trades.length, 2);
    near(session.trades.reduce((sum, trade) => sum + trade.gain, 0), session.gain, 0.05);
    near(session.trades.reduce((sum, trade) => sum + trade.charges, 0), session.charges, 0.05);
    const [first, second] = session.trades;
    assert.deepEqual([first.opened, first.closed, first.stop, second.stop, second.reason, second.legs.length], [560, 660, true, false, 'end of the day', 2]);
    assert.ok(first.peak >= first.gain + first.charges - 0.01);
    assert.ok(second.gain < 0 && second.peak >= 0, 'puts lose on a day that rises');
    assert.deepEqual(cleanSession(JSON.parse(JSON.stringify(session))), session, 'and the server keeps all of it');
});

const trade = (gain, more = {}) => ({ legs: [{ side: 'buy', kind: 'CE', strike: 25000, units: 65 }], opened: 600, closed: 620, paid: 8000, gain, charges: 50, peak: Math.max(0, gain + 50), stop: true, target: false, reason: 'you', ...more });
const session = (trades, more = {}) => ({ id: 'abcdef', at: 1, date: '2026-12-22', gain: trades.reduce((sum, item) => sum + item.gain, 0), charges: trades.length * 50, orders: trades.length * 2, trades, ...more });
const ids = (sessions, isGood) => findHabits(sessions).filter(habit => habit.isGood === isGood).map(habit => habit.id);

test('Finds habits that cost money, and good ones', () => {
    assert.deepEqual(findHabits([session(Array(ENOUGH - 1).fill(trade(-500)))]), [], 'not after a few trades');
    const spaced = (gains, more) => session(gains.map((gain, i) => trade(gain, { opened: 560 + i * 40, closed: 580 + i * 40, ...more })));

    assert.deepEqual(ids([spaced([300, 300, 300, 300, -900, -900, -900])], false), ['small-wins']);
    const numbers = summarize([spaced([300, 300, 300, 300, -900, -900, -900])]);
    assert.deepEqual([Math.round(numbers.needed), Math.round(numbers.right), numbers.wins, numbers.losses], [75, 57, 4, 3]);
    assert.deepEqual(ids([spaced([900, 900, 900, -300, -300, -300])], true), ['big-wins', 'stop']);
    assert.deepEqual(ids([spaced([900, 900, 900, -300, -300, -300])], false), []);

    assert.ok(ids([spaced([500, 500, -500, -500, 500, 400], { stop: false })], false).includes('no-stop'));
    assert.ok(ids([spaced([500, 500, -500, -500, 500, 400], { peak: 2000 })], false).includes('turned'));
    assert.ok(!ids([spaced([500, 500, -500, -500, 500, 400], { peak: 100 })], false).includes('turned'));
    assert.ok(ids([session([...[1, 2, 3].map(i => trade(500, { opened: 560 + i * 40, closed: 565 + i * 40 })), ...[1, 2, 3].map(i => trade(-500, { opened: 700 + i * 40, closed: 735 + i * 40 }))])], false).includes('holding'));
    assert.ok(ids([session([600, 622, 644, 666, 688].map(opened => trade(-500, { opened, closed: opened + 20 })))], false).includes('rushed'));
    assert.ok(!ids([600, 622, 644, 666, 688].map(opened => session([trade(-500, { opened, closed: opened + 20 })])), false).includes('rushed'), 'only within a session');
    assert.ok(ids([spaced([500, 500, 500, 500, 500, 500], { paid: 200000 })], false).includes('big'));
    assert.ok(ids([spaced([40, 40, 40, 40, 40, 40])], false).includes('charges'));
    assert.ok(ids([spaced([500, 500, 500, 500, 500, 500], { reason: 'end of the day' })], false).includes('no-plan'));
    const sold = trade(500, { legs: [{ side: 'sell', kind: 'PE', strike: 25000, units: 65 }], paid: -8000 });
    assert.equal(findHabits([spaced([300, 300, 300, 300, -900, -900, -900]), session([sold])])[0].id, 'open-ended', 'what can ruin someone comes first');
    for (const habit of findHabits([spaced([300, 300, 300, 300, -900, -900, -900], { stop: false, peak: 3000, reason: 'end of the day' }), session([sold])])) assert.ok(!/NaN|undefined|null|Infinity/.test(habit.title + habit.text), habit.text);
});

test('Sessions from before the coach do no harm', () => {
    const old = [{ id: 'before-1', at: 0, date: '2026-12-22', gain: -500, orders: 4, trades: [] }, { date: '2026-12-23', gain: 100 }];
    assert.deepEqual(findHabits(old), []);
    assert.deepEqual([summarize(old).gain, summarize(old).days, summarize(old).right, summarize([]).needed], [-400, 2, null, null]);
});

test('Says something about one day', () => {
    const texts = (trades, more) => reviewDay(session(trades, more)).map(({ text }) => text);
    assert.deepEqual(texts([]), []);
    const two = texts([trade(900), trade(-700, { peak: 2000 })]);
    assert.match(two[0], /Your best trade: Bought 25,000 call, ₹900 won/);
    assert.match(two[1], /₹700 lost\. It was ₹2,000 ahead at one point/);
    assert.match(texts([trade(-700, { stop: false })])[0], /It had no stop-loss/);
    assert.match(texts([trade(-60), trade(10)], { gain: -50, charges: 100 }).at(-1), /Before charges the day was a gain/);
    assert.equal(nameTrade({ legs: [1, 2, 3, 4] }), '4 options together');
});

test('The server accepts only sessions that make sense', () => {
    const good = session([trade(500)], { calls: { right: 1, total: 2 } });
    assert.deepEqual(cleanSession(good), good);
    assert.deepEqual(cleanSession({ ...good, userId: 'someone', extra: 1, trades: [{ ...good.trades[0], $set: 1, reason: 'x'.repeat(99) }] }).trades[0].reason.length, 40);
    assert.equal('userId' in cleanSession({ ...good, userId: 'someone' }), false);
    for (const bad of [null, {}, { ...good, id: '../x' }, { ...good, id: { $ne: 1 } }, { ...good, at: -1 }, { ...good, at: Date.now() * 2 }, { ...good, date: 'today' }, { ...good, gain: Infinity }, { ...good, gain: '5' }, { ...good, trades: 'x' },
        { ...good, trades: Array(201).fill(trade(1)) }, { ...good, trades: [null] }, { ...good, trades: [trade(1, { legs: [] })] }, { ...good, trades: [trade(NaN)] }, { ...good, trades: [trade(1, { opened: 5000 })] }, { ...good, trades: [trade(1, { legs: [{ side: 'hold', kind: 'CE', strike: 1, units: 1 }] })] }]) {
        assert.equal(cleanSession(bad), null, JSON.stringify(bad)?.slice(0, 80));
    }
    assert.deepEqual(cleanSession({ ...good, calls: { right: 5, total: 2 } }).calls, { right: 0, total: 0 });
});
