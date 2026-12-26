// The last test needs MongoDB, so it only runs when MONGODB_TEST_URI points at a throwaway database.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import mongoose from 'mongoose';
import { createAlerts, describeIpo, describePlan, findWarnings } from '../lib/alerts.js';
import { checkPlan } from '../lib/plans.js';
import { createKeys, createPush, isDevice } from '../lib/push.js';

const KEYS = { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) };
const device = (endpoint) => ({ endpoint, keys: KEYS });
const PHONE = 'https://fcm.googleapis.com/fcm/send/abc';

test('Only sends to the push services of browsers', () => {
    for (const url of [PHONE, 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://wns2-par02p.notify.windows.com/w/?token=x']) assert.ok(isDevice(device(url)), url);
    for (const url of ['http://fcm.googleapis.com/x', 'https://localhost/x', 'https://169.254.169.254/x', 'https://fcm.googleapis.com.evil.com/x', 'https://evil.com/?fcm.googleapis.com', 'https://fcm.googleapis.com:8080/x', 'https://evilpush.apple.com.co/x', 'nonsense', null]) {
        assert.ok(!isDevice(device(url)), String(url));
    }
    assert.ok(!isDevice({ endpoint: PHONE }) && !isDevice({ endpoint: PHONE, keys: { p256dh: 'short', auth: 'x' } }) && !isDevice(undefined));
});

test('Sends to all devices and forgets those that are gone', async () => {
    let devices = [{ _id: 1, ...device(PHONE) }, { _id: 2, ...device(`${PHONE}2`) }, { _id: 3, ...device(`${PHONE}3`) }];
    const sent = [];
    const push = createPush({
        PushDevice: { find: () => ({ lean: async () => devices }), deleteOne: async ({ _id }) => { devices = devices.filter(d => d._id !== _id); } },
        getKeys: async () => createKeys(), subject: 'https://example.com',
        sendNotification: async ({ endpoint }, body, { vapidDetails }) => {
            if (endpoint.endsWith('2')) throw Object.assign(new Error('Gone'), { statusCode: 410 });
            if (endpoint.endsWith('3')) throw Object.assign(new Error('Busy'), { statusCode: 503 });
            sent.push({ ...JSON.parse(body), subject: vapidDetails.subject });
        }
    });
    assert.equal(await push.send('u', { title: 'A', text: 'B', path: '/c', key: 'd' }), 1);
    assert.deepEqual(sent, [{ title: 'A', text: 'B', path: '/c', key: 'd', subject: 'https://example.com' }]);
    assert.deepEqual(devices.map(d => d._id), [1, 3], 'a busy service gets another chance');
});

test('Uses the latest price when it is newer than the daily ones', () => {
    const plan = { date: '2026-01-05', target: 110, stop: 90 };
    const candles = [[Date.parse('2026-01-05T03:45:00Z') / 1000, 100, 120, 80, 100]];
    const at = (current, now) => checkPlan(plan, { candles, current }, Date.parse(now));
    assert.deepEqual(at(111, '2026-01-06T09:00:00Z'), { status: 'target', reachedOn: '2026-01-06' });
    assert.equal(at(90, '2026-01-06T09:00:00Z').status, 'stop');
    assert.equal(at(111, '2026-01-05T09:00:00Z').status, 'open', 'not on the day it was saved');
    assert.equal(checkPlan(plan, { candles, current: 55, splits: [{ time: Date.parse('2026-01-20') / 1000, ratio: 2 }] }, Date.parse('2026-01-21')).status, 'target', 'a target of 110 is 55 after a split');
});

test('Finds what became worse', () => {
    const now = [['A', 'avoid'], ['B', 'avoid'], ['C', 'buy'], ['NEW', 'avoid']].map(([itemId, verdict]) => ({ itemId, verdict }));
    assert.deepEqual(findWarnings({ A: 'hold', B: 'avoid', C: 'avoid' }, now).map(item => item.itemId), ['A']);
});

test('Says things plainly', () => {
    const plan = describePlan({ _id: 1, symbol: 'M&M', name: 'Mahindra', target: 123456.5, stop: 1 }, { status: 'target', reachedOn: '2026-12-24' });
    assert.equal(plan.path, '/stock/M%26M');
    assert.match(plan.text, /₹1,23,456\.50 on 24 December/);
    const ipo = { id: 'x', name: 'X', subscription: 42.1, closeDate: '2026-12-30', demand: { openedHigher: 86, count: 7 } };
    assert.match(describeIpo(ipo, '2026-12-30').text, /closes today/);
    assert.match(describeIpo(ipo, '2026-12-29').text, /closes on 30 December/);
});

test('Tells the right people once', { skip: !process.env.MONGODB_TEST_URI }, async () => {
    // Apart from the other tests, which may run at the same time
    await mongoose.connect(process.env.MONGODB_TEST_URI, { dbName: 'fundx-alerts-test' });
    const names = ['Alert', 'AlertSetting', 'TradePlan', 'Watchlist', 'PortfolioEntry', 'Snapshot', 'User'];
    const models = Object.fromEntries(await Promise.all(names.map(async name => [name, (await import(`../models/${name}.js`)).default])));
    const { Alert, AlertSetting, TradePlan, Watchlist, PortfolioEntry, Snapshot, User } = models;
    try {
        await Promise.all(Object.values(models).map(model => model.deleteMany({})));
        await Alert.createIndexes();
        const [owner, watcher, quiet] = (await User.create(['owner', 'watcher', 'quiet'].map(username => ({ username, email: `${username}@example.com`, password: 'x' })))).map(user => String(user._id));
        await AlertSetting.create({ userId: quiet, prices: false, ratings: false, ipos: false });
        const plan = { type: 'stock', symbol: 'S', name: 'Share', date: '2026-01-05', price: 100, target: 110, stop: 90 };
        await TradePlan.create([{ ...plan, userId: owner }, { ...plan, userId: quiet }, { ...plan, userId: watcher, target: 200 }]);
        const entry = { type: 'stock', itemId: 'S', name: 'Share', kind: 'buy', date: '2026-01-01', units: 1, price: 100 };
        await PortfolioEntry.create([{ ...entry, userId: owner }, { ...entry, userId: quiet }, { ...entry, userId: watcher, itemId: 'SOLD' }]);
        await Watchlist.create({ userId: watcher, items: [{ type: 'mf', itemId: '1', name: 'Fund' }] });

        let now = Date.parse('2026-01-06T09:30:00Z');
        let verdicts = { shares: ['S', 'SOLD'].map(itemId => ({ itemId, name: itemId, verdict: 'hold' })), funds: [{ itemId: '1', name: 'Fund', verdict: 'hold' }] };
        const ipo = { id: 'x', name: 'X', verdict: 'apply', subscription: 60, closeDate: '2026-01-06', demand: { openedHigher: 93, count: 15 } };
        const pushed = [];
        const { check } = createAlerts({
            models, clock: () => now,
            finder: { getVerdicts: async () => verdicts, makeFresh: async () => {}, findIpos: async () => ({ open: [ipo, { ...ipo, id: 'late', closeDate: '2026-01-05' }, { ...ipo, id: 'weak', verdict: 'skip' }] }) },
            market: { findSecurity: async (symbol) => ({ symbol, price: 111 }), getCandles: async () => ({ candles: [[1, 100, 100, 100, 100]], splits: [] }) },
            holdings: { load: async (userId) => ({ portfolio: { holdings: userId === watcher ? [] : [{ type: 'stock', itemId: 'S' }] } }) },
            push: { send: async (userId, { key }) => { pushed.push([userId, key.split(':')[0]]); } }
        });

        assert.deepEqual(await check(), { prices: 1, ratings: 0, ipos: 2 }, 'nothing about ratings before there is something to compare with');
        assert.equal(await check(), null, 'not again right away');
        assert.equal(pushed.length, 3);
        assert.ok(!pushed.some(([userId]) => userId === quiet));

        now += 60 * 60 * 1000;
        verdicts = { shares: verdicts.shares.map(item => ({ ...item, verdict: 'avoid', why: 'It lost money' })), funds: [{ itemId: '1', name: 'Fund', verdict: 'avoid', why: 'It ranks 20 of 20' }] };
        assert.deepEqual(await check(), { prices: 0, ratings: 2, ipos: 0 }, 'the owner and the watcher, but not about what was sold');
        assert.match((await Alert.findOne({ userId: owner, kind: 'ratings' })).text, /It lost money\. You own it/);
        assert.match((await Alert.findOne({ userId: watcher, kind: 'ratings' })).text, /on your watchlist/);

        now += 60 * 60 * 1000;
        assert.deepEqual(await check(), { prices: 0, ratings: 0, ipos: 0 }, 'nobody hears the same twice');
        assert.ok((await Snapshot.findById('alert-verdicts')).data.shares.S);
    } finally {
        await Promise.all(Object.values(models).map(model => model.deleteMany({})));
        await mongoose.disconnect();
    }
});
