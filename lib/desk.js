/*
 * A paper trading account: play money, worked out from a list of orders. Used by the server for live
 * practice, and in the browser for past days.
 *
 * An order is { key, kind: 'CE' | 'PE', strike, expiry, side: 'buy' | 'sell', units, price, charges, time }.
 */
import { chargesOf, STRIKE_STEP } from './options.js';

export const START_MONEY = 500000;
const WORST_MOVE = 0.08; // What someone who sells options must be able to survive

export const keyOf = ({ kind, strike, expiry }) => `${expiry}:${strike}:${kind}`;
const round = (value) => Math.round(value * 100) / 100;

/** Adds one order to a position: { units, average, realised }. Selling what isn't owned makes units negative. */
const addOrder = (position, { side, units, price }) => {
    const change = side === 'buy' ? units : -units;
    const isMore = position.units === 0 || Math.sign(change) === Math.sign(position.units);
    if (isMore) {
        const total = Math.abs(position.units) + units;
        return { ...position, units: position.units + change, average: (position.average * Math.abs(position.units) + price * units) / total };
    }
    const closed = Math.min(units, Math.abs(position.units));
    const realised = position.realised + (price - position.average) * closed * Math.sign(position.units);
    const left = position.units + change;
    // Going past zero opens a new position at this price
    return { ...position, units: left, realised, average: left === 0 ? 0 : Math.sign(left) === Math.sign(position.units) ? position.average : price };
};

/** Everything about an account, from its orders */
export const readAccount = (orders, start = START_MONEY) => {
    const positions = new Map();
    let [cash, charges] = [start, 0];
    for (const order of orders) {
        const key = keyOf(order);
        const { kind, strike, expiry } = order;
        positions.set(key, addOrder(positions.get(key) || { key, kind, strike, expiry, units: 0, average: 0, realised: 0 }, order));
        cash += (order.side === 'sell' ? 1 : -1) * order.price * order.units - order.charges;
        charges += order.charges;
    }
    const all = [...positions.values()];
    return { start, cash: round(cash), charges: round(charges), realised: round(all.reduce((sum, p) => sum + p.realised, 0)), positions: all, open: all.filter(p => p.units !== 0) };
};

const worthAt = (positions, spot) => positions.reduce((sum, { kind, strike, units }) => sum + units * Math.max(0, kind === 'CE' ? spot - strike : strike - spot), 0);

/** Money that sold options could cost if the NIFTY moved 8% either way. Bought options lower it. */
export const blockedMoney = (open, spot) => {
    if (!open.some(position => position.units < 0)) return 0;
    const [low, high] = [spot * (1 - WORST_MOVE), spot * (1 + WORST_MOVE)];
    // Between strikes the worth is a straight line, so its lowest point is at a strike or an end
    const points = [low, high, ...open.map(position => position.strike).filter(strike => strike > low && strike < high)];
    return round(Math.max(0, -Math.min(...points.map(point => worthAt(open, point)))));
};

/** The account with today's prices. `priceOf` returns the price of a position, or null. */
export const valueAccount = (account, priceOf, spot) => {
    const open = account.open.map(position => {
        const price = priceOf(position);
        return { ...position, price, value: price === null ? null : round(price * position.units), gain: price === null ? null : round((price - position.average) * position.units) };
    });
    const worth = open.reduce((sum, position) => sum + (position.value ?? position.average * position.units), 0);
    const blocked = blockedMoney(account.open, spot);
    const equity = round(account.cash + worth);
    return { ...account, open, equity, gain: round(equity - account.start), blocked, free: round(account.cash - blocked) };
};

/** Why an order can't be placed, or null if it can. Closing a position is always possible. */
export const whyNot = (orders, order, spot, start = START_MONEY) => {
    const before = readAccount(orders, start);
    const own = before.open.find(position => position.key === keyOf(order))?.units || 0;
    const change = order.side === 'buy' ? order.units : -order.units;
    if (own && Math.sign(own) !== Math.sign(change) && order.units <= Math.abs(own)) return null;
    const after = readAccount([...orders, order], start);
    const free = after.cash - blockedMoney(after.open, spot);
    return free < 0 ? `You need ₹${Math.ceil(-free).toLocaleString('en-IN')} more free money for this` : null;
};

/** Turns what someone wants into an order, with its costs */
export const makeOrder = ({ kind, strike, expiry, side, units, price, time }) => ({ kind, strike, expiry, side, units, price: round(price), charges: chargesOf({ side, price, units }), time });

/** The result at expiry for a range of index levels: [[level, rupees]]. Includes what was paid and got, without costs. */
export const payoffOf = (open, spot, { width = 0.03, points = 61 } = {}) => {
    const paid = open.reduce((sum, { average, units }) => sum + average * units, 0);
    const levels = new Set(Array.from({ length: points }, (_, i) => Math.round(spot * (1 - width + (2 * width * i) / (points - 1)))));
    for (const { strike } of open) if (Math.abs(strike / spot - 1) < width) levels.add(strike);
    return [...levels].sort((a, b) => a - b).map(level => [level, round(worthAt(open, level) - paid)]);
};

/** The most that can be won and lost at expiry, and the levels in between where the result is zero. Null means without limit. */
export const limitsOf = (open) => {
    if (!open.length) return { best: 0, worst: 0, even: [] };
    const paid = open.reduce((sum, { average, units }) => sum + average * units, 0);
    const strikes = [...new Set(open.map(position => position.strike))].sort((a, b) => a - b);
    const levels = [0, ...strikes, strikes.at(-1) * 2];
    const results = levels.map(level => worthAt(open, level) - paid);
    const slope = open.filter(position => position.kind === 'CE').reduce((sum, position) => sum + position.units, 0);
    const even = [];
    for (let i = 1; i < levels.length; i++) {
        const [a, b] = [results[i - 1], results[i]];
        if ((a < 0 && b > 0) || (a > 0 && b < 0)) even.push(Math.round(levels[i - 1] + ((levels[i] - levels[i - 1]) * -a) / (b - a)));
    }
    const ends = results.slice(0, -1);
    return { best: slope > 0 ? null : round(Math.max(...ends)), worst: slope < 0 ? null : round(Math.min(...ends)), even };
};

export const strikeNear = (spot) => Math.round(spot / STRIKE_STEP) * STRIKE_STEP;

/** Ready-made trades. `legs` are [side, kind, steps of 50 away from the nearest strike]. */
export const STRATEGIES = [
    { id: 'call', name: 'Buy a call', view: 'Strong rise', legs: [['buy', 'CE', 0]] },
    { id: 'put', name: 'Buy a put', view: 'Strong fall', legs: [['buy', 'PE', 0]] },
    { id: 'bull', name: 'Bull spread', view: 'Small rise', legs: [['buy', 'CE', 0], ['sell', 'CE', 4]] },
    { id: 'bear', name: 'Bear spread', view: 'Small fall', legs: [['buy', 'PE', 0], ['sell', 'PE', -4]] },
    { id: 'straddle', name: 'Straddle', view: 'Big move, either way', legs: [['buy', 'CE', 0], ['buy', 'PE', 0]] },
    { id: 'condor', name: 'Iron condor', view: 'Hardly any move', legs: [['buy', 'PE', -8], ['buy', 'CE', 8], ['sell', 'PE', -4], ['sell', 'CE', 4]] }
];
