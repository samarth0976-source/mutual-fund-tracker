// Runs the real server against a fake Cashfree. Always covers users.json storage;
// also covers MongoDB when MONGODB_TEST_URI points at a throwaway database.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

const SERVER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'server.js');
const JWT_SECRET = 'test-secret';
const ADMIN_KEY = 'test-admin-key';
const DAY_MS = 24 * 60 * 60 * 1000;

// Empty values stop a developer's own .env from being used by the tests
const isolatedEnv = {
    PATH: process.env.PATH, HOME: process.env.HOME,
    MONGODB_URI: '', UPSTASH_REDIS_REST_URL: '', UPSTASH_REDIS_REST_TOKEN: '', GEMINI_API_KEY: '',
    FRONTEND_URL: 'https://app.example', TRUST_PROXY: '1'
};

const listen = (server) => new Promise(resolve => server.listen(0, () => resolve(server.address().port)));

const freePort = async () => {
    const server = http.createServer();
    const port = await listen(server);
    await new Promise(resolve => server.close(resolve));
    return port;
};

test('without a database, refuses to start without a private JWT_SECRET', () => {
    for (const secret of ['', 'your-secret-key-change-this-in-production']) {
        const { status, stderr } = spawnSync('node', [SERVER], {
            env: { ...isolatedEnv, JWT_SECRET: secret }, encoding: 'utf-8', timeout: 20000
        });
        assert.equal(status, 1);
        assert.match(stderr, /JWT_SECRET/);
    }
});

const storages = [{ name: 'users.json', mongoUri: '' }];
if (process.env.MONGODB_TEST_URI) storages.push({ name: 'MongoDB', mongoUri: process.env.MONGODB_TEST_URI });

for (const { name, mongoUri } of storages) {
    describe(`with ${name}`, () => {
        const orders = new Map();
        let baseUrl, child, cashfree, dir, output = '';

        before(async () => {
            cashfree = http.createServer((req, res) => {
                let body = '';
                req.on('data', chunk => { body += chunk; });
                req.on('end', () => {
                    let order = orders.get(req.url.split('/').pop());
                    if (req.method === 'POST') {
                        order = { ...JSON.parse(body), order_status: 'ACTIVE', payment_session_id: 'session' };
                        orders.set(order.order_id, order);
                    }
                    res.writeHead(order ? 200 : 404, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify(order || { message: 'order not found' }));
                });
            });
            dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fundx-test-'));
            const port = await freePort();
            baseUrl = `http://localhost:${port}`;
            child = spawn('node', [SERVER], {
                env: {
                    ...isolatedEnv, PORT: port, JWT_SECRET, ADMIN_KEY, MONGODB_URI: mongoUri,
                    USERS_FILE: path.join(dir, 'users.json'),
                    CASHFREE_APP_ID: 'app', CASHFREE_SECRET: 'cashfree-secret',
                    CASHFREE_BASE_URL: `http://localhost:${await listen(cashfree)}`
                }
            });
            child.stdout.on('data', data => { output += data; });
            child.stderr.on('data', data => { output += data; });
            for (let i = 0; i < 100; i++) {
                if (await fetch(`${baseUrl}/health`).then(r => r.ok, () => false)) {
                    if (mongoUri) assert.match(output, /Connected to MongoDB/);
                    return;
                }
                await new Promise(resolve => setTimeout(resolve, 200));
            }
            throw new Error(`Server did not start:\n${output}`);
        });

        after(async () => {
            child?.kill();
            cashfree?.close();
            await fs.rm(dir, { recursive: true, force: true });
        });

        const call = async (method, url, { token, body, headers } = {}) => {
            const response = await fetch(baseUrl + url, {
                method,
                headers: {
                    'Content-Type': 'application/json',
                    ...(token && { Authorization: `Bearer ${token}` }),
                    ...headers
                },
                body: body && JSON.stringify(body)
            });
            return { status: response.status, data: await response.json() };
        };

        let count = 0;
        const signUp = async () => {
            const username = `user${Date.now()}${count++}`;
            const credentials = { username, email: `${username}@example.com`, password: 'correct-password' };
            const { status, data } = await call('POST', '/api/auth/signup', { body: credentials });
            assert.equal(status, 200, JSON.stringify(data));
            return { ...credentials, id: data.user.id, token: data.token };
        };

        const createOrder = async (user, { paid = true, type = 'create-order' } = {}) => {
            const { status, data } = await call('POST', `/api/payment/${type}`, { token: user.token });
            assert.equal(status, 200, JSON.stringify(data));
            if (paid) orders.get(data.order_id).order_status = 'PAID';
            return data.order_id;
        };
        const verify = (user, orderId) => call('POST', '/api/payment/verify', { token: user.token, body: { orderId } });
        const getUser = async (user) => (await call('GET', '/api/auth/user', { token: user.token })).data.user;

        test('the finder only accepts real answers', async () => {
            for (const query of ['plan', 'plan?horizon=long&fall=7&aim=growth&amount=1000', 'plan?horizon=__proto__&fall=10&aim=steady&amount=1000', 'plan?horizon=long&fall=10&aim=steady&amount=1', 'plan?horizon=short&fall=10&aim=tax&amount=1000', 'shares?horizon=lucky']) {
                assert.equal((await call('GET', `/api/finder/${query}`)).status, 400, query);
            }
            assert.equal((await call('GET', '/api/finder/holdings')).status, 401);
        });

        test('a paid order activates Pro for 30 days', async () => {
            const user = await signUp();
            const { data } = await verify(user, await createOrder(user));
            assert.equal(data.success, true);
            assert.equal(data.user.isPro, true);
            assert.equal(data.user.daysRemaining, 30);
            assert.equal((await getUser(user)).isPro, true);
        });

        test('one order counts once, even when verified repeatedly and at the same time', async () => {
            const user = await signUp();
            const orderId = await createOrder(user);
            const results = await Promise.all(Array.from({ length: 8 }, () => verify(user, orderId)));
            results.push(await verify(user, orderId));
            assert.ok(results.every(r => r.data.success));
            assert.equal((await getUser(user)).daysRemaining, 30);
        });

        test('renewing early keeps the remaining days', async () => {
            const user = await signUp();
            await verify(user, await createOrder(user));
            await verify(user, await createOrder(user, { type: 'renew' }));
            assert.equal((await getUser(user)).daysRemaining, 60);
        });

        test('orders that are unpaid, failed, underpaid, foreign, unknown or malformed give nothing', async () => {
            const [user, other] = [await signUp(), await signUp()];

            assert.equal((await verify(user, await createOrder(user, { paid: false }))).data.status, 'pending');

            const expired = await createOrder(user);
            orders.get(expired).order_status = 'EXPIRED';
            assert.equal((await verify(user, expired)).data.status, 'failed');

            const cheap = await createOrder(user);
            orders.get(cheap).order_amount = 1;
            assert.equal((await verify(user, cheap)).data.status, 'failed');

            assert.equal((await verify(user, await createOrder(other))).status, 404);
            assert.equal((await verify(user, 'ORDER_unknown')).status, 404);
            for (const bad of ['../orders', 'a?b', { $ne: 1 }, undefined]) {
                assert.equal((await verify(user, bad)).status, 400);
            }
            assert.equal((await getUser(user)).isPro, false);
        });

        test('customers return to our own site after paying', async () => {
            const orderId = await createOrder(await signUp());
            assert.equal(orders.get(orderId).order_meta.return_url,
                `https://app.example/payment/status?order_id=${orderId}`);
        });

        test('fund search is refused without an active Pro subscription', async () => {
            const user = await signUp();
            assert.equal((await call('GET', '/api/funds/overlap?codes=1')).status, 401);
            assert.equal((await call('GET', '/api/funds/overlap?codes=1', { token: user.token })).status, 403);

            // Claiming Pro inside the token makes no difference
            const claimsPro = jwt.sign({ id: user.id, isPro: true }, JWT_SECRET);
            assert.equal((await call('GET', '/api/funds/overlap?codes=1', { token: claimsPro })).status, 403);

            // A too-short query is answered without contacting the fund list
            await verify(user, await createOrder(user));
            assert.equal((await call('GET', '/api/funds/overlap?codes=1', { token: user.token })).status, 400);
        });

        test('deleting an account removes it and its watchlists', async () => {
            const user = await signUp();
            if (mongoUri) {
                assert.equal((await call('POST', '/api/watchlist', { token: user.token, body: { name: 'Mine' } })).status, 201);
            }
            assert.equal((await call('DELETE', '/api/auth/account', { token: user.token })).status, 200);
            assert.equal((await call('GET', '/api/auth/user', { token: user.token })).status, 404);
            assert.equal((await call('DELETE', '/api/auth/account', { token: user.token })).status, 404);
            if (mongoUri) {
                assert.deepEqual((await call('GET', '/api/watchlist', { token: user.token })).data.watchlists, []);
            }
            const login = { emailOrUsername: user.username, password: user.password };
            assert.equal((await call('POST', '/api/auth/login', { body: login })).status, 401);
        });

        test('a subscription past its grace period is downgraded', async () => {
            const user = await signUp();
            await verify(user, await createOrder(user));

            const setExpiry = async (ms) => {
                const subscriptionExpiry = new Date(Date.now() + ms);
                if (mongoUri) {
                    const db = await mongoose.createConnection(mongoUri).asPromise();
                    const _id = new mongoose.Types.ObjectId(user.id);
                    await db.collection('users').updateOne({ _id }, { $set: { subscriptionExpiry } });
                    await db.close();
                } else {
                    const file = path.join(dir, 'users.json');
                    const users = JSON.parse(await fs.readFile(file, 'utf-8'));
                    users.find(u => u.id === user.id).subscriptionExpiry = subscriptionExpiry.toISOString();
                    await fs.writeFile(file, JSON.stringify(users));
                }
            };

            await setExpiry(-DAY_MS / 2);
            assert.equal((await getUser(user)).isGracePeriod, true);
            await setExpiry(-2 * DAY_MS);
            assert.equal((await getUser(user)).isPro, false);
            assert.equal((await call('GET', '/api/funds/overlap?codes=1', { token: user.token })).status, 403);
        });

        test('simultaneous signups with the same name create one account', async () => {
            const body = { username: `dup${Date.now()}`, email: `dup${Date.now()}@example.com`, password: 'password1' };
            const results = await Promise.all(Array.from({ length: 4 }, () => call('POST', '/api/auth/signup', { body })));
            assert.equal(results.filter(r => r.status === 200).length, 1);
        });

        test('logins signed with the old default secret are rejected', async () => {
            const user = await signUp();
            const token = jwt.sign({ id: user.id }, 'your-secret-key-change-this-in-production');
            assert.equal((await call('GET', '/api/auth/user', { token })).status, 403);
        });

        test('clearing the cache needs the admin key', async () => {
            assert.equal((await call('POST', '/api/cache/clear')).status, 403);
            assert.equal((await call('POST', '/api/cache/clear', { headers: { 'x-admin-key': 'wrong' } })).status, 403);
            const ok = await call('POST', '/api/cache/clear', { headers: { 'x-admin-key': ADMIN_KEY } });
            assert.equal(ok.status, 200);
        });

        test('login accepts only text and slows down password guessing', async () => {
            const user = await signUp();
            const login = (emailOrUsername, password) =>
                call('POST', '/api/auth/login', { body: { emailOrUsername, password } });

            assert.equal((await login({ $ne: null }, user.password)).status, 400);
            assert.equal((await login(user.username, user.password)).status, 200);
            for (let i = 0; i < 10; i++) assert.equal((await login(user.username, 'wrong')).status, 401);
            assert.equal((await login(user.username, 'wrong')).status, 429);

            // Other accounts aren't affected
            const other = await signUp();
            assert.equal((await login(other.username, other.password)).status, 200);
        });

        test('changing the password needs the current one', async () => {
            const user = await signUp();
            const change = (currentPassword, newPassword) =>
                call('POST', '/api/auth/password', { token: user.token, body: { currentPassword, newPassword } });
            const login = (password) =>
                call('POST', '/api/auth/login', { body: { emailOrUsername: user.email.toUpperCase(), password } });

            assert.equal((await change('wrong', 'new-password')).status, 400);
            assert.equal((await change(user.password, 'short')).status, 400);
            assert.equal((await change(user.password, 'new-password')).status, 200);
            assert.equal((await login(user.password)).status, 401);
            assert.equal((await login('new-password')).status, 200);
        });

        test('signup refuses bad names and email addresses', async () => {
            const signup = (username, email) =>
                call('POST', '/api/auth/signup', { body: { username, email, password: 'password1' } });
            assert.equal((await signup('someone@example.com', 'a@example.com')).status, 400);
            assert.equal((await signup('ab', 'a@example.com')).status, 400);
            assert.equal((await signup('someone', 'not-an-email')).status, 400);
        });

        test('unknown API addresses and broken requests get JSON errors', async () => {
            assert.equal((await call('GET', '/api/nope')).status, 404);
            const broken = await fetch(`${baseUrl}/api/auth/login`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{'
            });
            assert.equal(broken.status, 400);
            assert.ok((await broken.json()).error);
        });

        if (mongoUri) {
            test('watchlists: add, refuse duplicates, rename, remove, and keep others out', async () => {
                const [user, other] = [await signUp(), await signUp()];
                const as = (who) => (method, url, body) => call(method, `/api/watchlist${url}`, { token: who.token, body });
                const [mine, theirs] = [as(user), as(other)];
                const item = { type: 'mf', itemId: '120828', name: 'A fund' };

                const { _id } = (await mine('POST', '', { name: ' Core ' })).data.watchlist;
                const adds = await Promise.all(Array.from({ length: 5 }, () => mine('POST', `/${_id}/items`, item)));
                assert.equal(adds.filter(r => r.status === 200).length, 1);
                assert.equal((await mine('POST', `/${_id}/items`, { ...item, type: 'crypto' })).status, 400);
                assert.equal((await mine('PUT', `/${_id}`, { name: 'Renamed' })).data.watchlist.name, 'Renamed');

                for (const [method, url, body] of [
                    ['PUT', `/${_id}`, { name: 'x' }], ['DELETE', `/${_id}`], ['POST', `/${_id}/items`, item],
                    ['DELETE', '/not-an-id']
                ]) assert.equal((await theirs(method, url, body)).status, 404);

                const [saved] = (await mine('GET', '')).data.watchlists;
                assert.equal(saved.items.length, 1);
                assert.equal((await mine('DELETE', `/${_id}/items/${saved.items[0]._id}`)).data.watchlist.items.length, 0);
                assert.equal((await mine('DELETE', `/${_id}`)).status, 200);
            });

            test('price plans: only sensible ones are saved, and nobody else can see or remove them', async () => {
                const [user, other] = [await signUp(), await signUp()];
                assert.equal((await call('GET', '/api/plans')).status, 401);
                assert.deepEqual((await call('GET', '/api/plans', { token: user.token })).data, { plans: [] });
                const valid = { symbol: 'TCS', price: 100, target: 110, stop: 95 };
                for (const change of [{ target: 90 }, { stop: 105 }, { stop: 0 }, { price: '100' }, { target: { $gt: 0 } }]) {
                    assert.equal((await call('POST', '/api/plans', { token: user.token, body: { ...valid, ...change } })).status, 400, JSON.stringify(change));
                }

                const db = await mongoose.createConnection(mongoUri).asPromise();
                const TradePlan = db.collection('tradeplans');
                const add = () => TradePlan.insertOne({ ...valid, userId: String(user.id), type: 'stock', name: 'TCS', date: '2026-01-01' });
                const { insertedId } = await add();
                assert.equal((await call('DELETE', `/api/plans/${insertedId}`, { token: other.token })).status, 404);
                assert.equal((await call('DELETE', '/api/plans/not-an-id', { token: user.token })).status, 404);
                assert.equal((await call('DELETE', `/api/plans/${insertedId}`, { token: user.token })).status, 200);

                await add();
                assert.equal((await call('DELETE', '/api/auth/account', { token: user.token })).status, 200);
                assert.equal(await TradePlan.countDocuments({ userId: String(user.id) }), 0);
                await db.close();
            });

            test('alerts: settings and devices belong to one person', async () => {
                const [user, other] = [await signUp(), await signUp()];
                const mine = (method, url = '', body) => call(method, `/api/alerts${url}`, { token: user.token, body });
                assert.equal((await call('GET', '/api/alerts')).status, 401);
                assert.deepEqual((await mine('GET')).data, { alerts: [], unread: 0, settings: { prices: true, ratings: true, ipos: true } });
                for (const body of [{}, { gold: true }, { prices: 'no' }, { userId: 'x' }]) assert.equal((await mine('PUT', '/settings', body)).status, 400, JSON.stringify(body));
                assert.equal((await mine('PUT', '/settings', { ipos: false })).status, 200);
                assert.deepEqual((await mine('GET')).data.settings, { prices: true, ratings: true, ipos: false });

                const { key } = (await mine('GET', '/key')).data;
                assert.equal(key, (await call('GET', '/api/alerts/key', { token: other.token })).data.key, 'the same key for everyone, always');
                const device = { endpoint: `https://fcm.googleapis.com/fcm/send/${user.username}`, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } };
                assert.equal((await mine('POST', '/devices', { ...device, endpoint: 'https://example.com/x' })).status, 400);
                assert.equal((await mine('POST', '/devices', device)).status, 201);
                const db = await mongoose.createConnection(mongoUri).asPromise();
                const PushDevice = db.collection('pushdevices');
                await call('DELETE', '/api/alerts/devices', { token: other.token, body: device });
                assert.equal((await PushDevice.findOne({ endpoint: device.endpoint })).userId, String(user.id), 'nobody else can turn it off');
                assert.equal((await call('POST', '/api/alerts/devices', { token: other.token, body: device })).status, 201);
                assert.equal(await PushDevice.countDocuments({ endpoint: device.endpoint }), 1, 'a shared browser belongs to the last person');
                assert.equal((await mine('POST', '/devices', device)).status, 201);

                const Alert = db.collection('alerts');
                await Alert.insertOne({ userId: String(user.id), key: 'k', kind: 'prices', title: 'T', text: 'X', path: '/', readAt: null, createdAt: new Date() });
                assert.equal((await call('GET', '/api/alerts', { token: other.token })).data.unread, 0);
                assert.equal((await mine('GET')).data.unread, 1);
                await mine('POST', '/read');
                assert.equal((await mine('GET')).data.unread, 0);
                assert.equal((await call('GET', '/api/alerts/check')).status, 202);

                assert.equal((await call('DELETE', '/api/auth/account', { token: user.token })).status, 200);
                for (const name of ['alerts', 'pushdevices', 'alertsettings']) assert.equal(await db.collection(name).countDocuments({ userId: String(user.id) }), 0, name);
                await db.close();
            });

            test('practice days are kept with the account, and only for it', async () => {
                const [user, other] = [await signUp(), await signUp()];
                const day = (id, at, more = {}) => ({ id, at, date: '2026-12-22', gain: -120.5, charges: 50, orders: 2, calls: { right: 1, total: 2 },
                    trades: [{ legs: [{ side: 'buy', kind: 'CE', strike: 25000, units: 65 }], opened: 600, closed: 640, paid: 8000, gain: -120.5, charges: 50, peak: 300, stop: true, target: false, reason: 'you' }], ...more });
                const send = (token, sessions) => call('POST', '/api/practice', { token, body: { sessions } });
                assert.equal((await call('GET', '/api/practice')).status, 401);
                const first = await send(user.token, [day('day-two', 2), day('day-one', 1), day('bad', 1, { gain: 'x' })]);
                if (first.status === 503) return; // Needs MongoDB
                assert.equal(first.status, 201);
                assert.deepEqual(first.data.sessions, [day('day-one', 1), day('day-two', 2)], 'in the order they were played');
                await Promise.all([send(user.token, [day('day-one', 1, { gain: 999 })]), send(user.token, [day('day-one', 1)])]);
                assert.deepEqual((await call('GET', '/api/practice', { token: user.token })).data.sessions, [day('day-one', 1), day('day-two', 2)], 'sending again changes nothing');
                assert.equal((await send(user.token, [])).status, 400);
                assert.equal((await send(user.token, [{ id: { $ne: null } }])).status, 400);
                assert.deepEqual((await call('GET', '/api/practice', { token: other.token })).data.sessions, []);
                assert.equal((await send(other.token, [day('day-one', 1)])).status, 201, 'the same id for someone else');
                assert.deepEqual((await call('DELETE', '/api/practice', { token: user.token })).data, { deleted: 2 });
                assert.equal((await call('GET', '/api/practice', { token: other.token })).data.sessions.length, 1);
            });

            test('live practice is closed unless it is opened for someone', async () => {
                const user = await signUp();
                assert.equal((await call('GET', '/api/paper')).status, 401);
                assert.equal((await call('GET', '/api/paper', { token: user.token })).status, 403);
                assert.equal((await call('POST', '/api/paper/orders', { token: user.token, body: { legs: [] } })).status, 403);
                assert.equal((await call('GET', '/api/nifty/day/__proto__')).status === 200, false);
            });

            test('portfolio: only valid entries are saved, and nobody else can change them', async () => {
                const [user, other] = [await signUp(), await signUp()];
                const add = (body) => call('POST', '/api/portfolio/entries', { token: user.token, body });
                const valid = { type: 'mf', itemId: '120828', kind: 'buy', date: '2024-06-03', amount: 1000 };

                assert.equal((await call('GET', '/api/portfolio')).status, 401);
                const empty = await call('GET', '/api/portfolio', { token: user.token });
                assert.deepEqual([empty.status, empty.data.entries, empty.data.holdings, empty.data.history], [200, [], [], []]);
                for (const change of [
                    { type: 'gold' }, { itemId: { $ne: 1 } }, { itemId: '' }, { kind: 'gift' }, { date: '2999-01-01' },
                    { date: '2024-02-31' }, { date: 'today' }, { type: 'stock', kind: 'sip' }, { endDate: '2024-07-01' }
                ]) assert.equal((await add({ ...valid, ...change })).status, 400, JSON.stringify(change));

                const db = await mongoose.createConnection(mongoUri).asPromise();
                const PortfolioEntry = db.collection('portfolioentries');
                const { insertedId } = await PortfolioEntry.insertOne({ ...valid, userId: String(user.id), name: 'A fund', kind: 'sip', endDate: null });
                for (const [method, url] of [['DELETE', `/${insertedId}`], ['POST', `/${insertedId}/stop`], ['DELETE', '/not-an-id'], ['POST', '/not-an-id/stop']]) {
                    assert.equal((await call(method, `/api/portfolio/entries${url}`, { token: other.token })).status, 404);
                }
                assert.equal((await call('POST', `/api/portfolio/entries/${insertedId}/stop`, { token: user.token })).status, 200);
                assert.match((await PortfolioEntry.findOne({ _id: insertedId })).endDate, /^\d{4}-\d{2}-\d{2}$/);

                assert.equal((await call('GET', '/api/portfolio/xray', { token: user.token })).status, 403);

                // A statement that makes no sense, and undoing imports without touching typed entries
                const entry = { kind: 'buy', date: '2024-01-05', units: 1, price: 1 };
                const statement = { from: '2024-01-01', to: '2024-12-31', schemes: [{ code: '1', source: 'a'.repeat(32), opening: 0, entries: [entry] }] };
                for (const body of [{}, { ...statement, from: '2025-01-01' }, { ...statement, schemes: [] }, { ...statement, schemes: [{ ...statement.schemes[0], source: { $ne: 1 } }] }, { ...statement, schemes: [null] }]) {
                    assert.equal((await call('POST', '/api/portfolio/import', { token: user.token, body })).status, 400);
                }
                assert.equal((await call('POST', '/api/portfolio/import', { body: statement })).status, 401);
                await PortfolioEntry.insertOne({ ...valid, userId: String(user.id), name: 'A fund', units: 1, price: 1, source: 'b'.repeat(32) });
                assert.equal((await call('DELETE', '/api/portfolio/import', { token: other.token })).data.deleted, 0);
                assert.equal((await call('DELETE', '/api/portfolio/import', { token: user.token })).data.deleted, 1);
                assert.equal(await PortfolioEntry.countDocuments({ userId: String(user.id) }), 1);

                assert.equal((await call('DELETE', '/api/auth/account', { token: user.token })).status, 200);
                assert.equal(await PortfolioEntry.countDocuments({ userId: String(user.id) }), 0);
                await db.close();
            });

            test('contact messages are saved', async () => {
                const user = await signUp();
                const body = { name: 'A', email: 'a@example.com', subject: 'Hi', message: 'Hello' };
                assert.equal((await call('POST', '/api/contact', { body })).status, 401);
                assert.equal((await call('POST', '/api/contact', { token: user.token, body: { ...body, message: ' ' } })).status, 400);
                assert.equal((await call('POST', '/api/contact', { token: user.token, body: { ...body, message: 'x'.repeat(5001) } })).status, 400);
                assert.equal((await call('POST', '/api/contact', { token: user.token, body })).status, 201);
            });

            test('without JWT_SECRET, a private key is kept in the database across restarts', async () => {
                const start = async () => {
                    const port = await freePort();
                    const server = spawn('node', [SERVER], {
                        env: { ...isolatedEnv, PORT: port, MONGODB_URI: mongoUri, JWT_SECRET: '' }
                    });
                    const url = `http://localhost:${port}`;
                    for (let i = 0; i < 100; i++) {
                        const status = await fetch(`${url}/api/status`).then(r => r.json(), () => null);
                        if (status?.accounts === 'mongodb') break;
                        await new Promise(resolve => setTimeout(resolve, 100));
                    }
                    return { server, url };
                };
                const { username, password } = await signUp();
                const first = await start();
                const login = await fetch(`${first.url}/api/auth/login`, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ emailOrUsername: username, password })
                });
                const { token } = await login.json();
                first.server.kill();

                const second = await start();
                const me = await fetch(`${second.url}/api/auth/user`, { headers: { Authorization: `Bearer ${token}` } });
                second.server.kill();
                assert.equal(me.status, 200);
                // Not the key used by the server that has JWT_SECRET set
                assert.throws(() => jwt.verify(token, JWT_SECRET));
            });
        }

        test('the Cashfree secret never reaches the logs', () => {
            assert.ok(!output.includes('cashfree-secret'));
        });
    });
}
