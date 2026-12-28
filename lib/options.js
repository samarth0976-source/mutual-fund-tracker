/*
 * Prices, risks and costs of NIFTY options. Used by the server and in the browser.
 *
 * Volatility counts trading time, as prices hardly move while the market is closed. Options then follow
 * the India VIX: fitted on 44,000 real prices from 25 days up to 23 December 2026, half of those days
 * give prices for the other half that are typically 4 to 5% off. None had under two days to expiry.
 */
import { CLOSES, dateOf, isWeekday, minuteOf, OPENS } from './candles.js';

export const LOT = 65;
export const STRIKE_STEP = 50;
const DAYS_A_YEAR = 252;
const CARRY = 0.068; // A year, from futures and options prices
const SMILE = { level: 0.977, tilt: -0.043, curve: 0.04, short: -0.148, shortDays: 6, vix: -0.0287, vixFrom: 13, vixRange: [12, 18] };

const density = (x) => Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI);
/** The normal distribution, to 7 digits */
const normal = (x) => {
    const t = 1 / (1 + 0.2316419 * Math.abs(x));
    const tail = density(x) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return x >= 0 ? 1 - tail : tail;
};

const nextDate = (date) => new Date(Date.parse(`${date}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);

/**
 * Trading days left until an option expires, with a part of today. `isTrading` tells whether the
 * market is open on a date.
 */
export const daysLeft = (time, expiry, isTrading = isWeekday) => {
    const today = dateOf(time);
    if (today > expiry) return 0;
    const minute = Math.min(CLOSES, Math.max(OPENS, minuteOf(time)));
    let days = isTrading(today) ? (CLOSES - minute) / (CLOSES - OPENS) : 0;
    for (let date = nextDate(today); date <= expiry; date = nextDate(date)) if (isTrading(date)) days++;
    return days;
};

/** The NIFTY expiry of a week: Tuesday, or the trading day before it when that is a holiday */
export const expiryAfter = (date, isTrading = isWeekday) => {
    let expiry = date;
    while (new Date(`${expiry}T00:00:00Z`).getUTCDay() !== 2) expiry = nextDate(expiry);
    while (!isTrading(expiry) && expiry > date) expiry = new Date(Date.parse(`${expiry}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
    return expiry;
};

/** The price that futures imply for an expiry */
const forwardOf = (spot, time, expiry) => spot * Math.exp(CARRY * Math.max(0, (Date.parse(`${expiry}T10:00:00Z`) / 1000 - time) / (365 * 86400)));

/** Price and risks of one option. `days` are trading days left, and `volatility` is a year's, as a fraction. */
export const priceOption = ({ kind, strike, forward, days, volatility }) => {
    const isCall = kind === 'CE';
    const intrinsic = Math.max(0, isCall ? forward - strike : strike - forward);
    if (days <= 0 || volatility <= 0) return { price: intrinsic, delta: intrinsic ? (isCall ? 1 : -1) : 0, gamma: 0, theta: 0, vega: 0 };
    const root = Math.sqrt(days / DAYS_A_YEAR);
    const spread = volatility * root;
    const d1 = Math.log(forward / strike) / spread + spread / 2;
    const d2 = d1 - spread;
    return {
        price: isCall ? forward * normal(d1) - strike * normal(d2) : strike * normal(-d2) - forward * normal(-d1),
        delta: isCall ? normal(d1) : normal(d1) - 1,
        gamma: density(d1) / (forward * spread),
        theta: -(forward * density(d1) * volatility) / (2 * root) / DAYS_A_YEAR, // For one trading day
        vega: (forward * density(d1) * root) / 100 // For one point of volatility
    };
};

/** The volatility that the market would give a strike, from the VIX */
export const smileOf = ({ strike, forward, days, vix }) => {
    const base = vix / 100;
    const distance = Math.log(strike / forward) / (base * Math.sqrt(Math.max(days, 0.05) / DAYS_A_YEAR));
    const bounded = Math.max(-4, Math.min(4, distance));
    // Only as far as the VIX went while this was measured
    const nervous = Math.max(SMILE.vixRange[0], Math.min(SMILE.vixRange[1], vix)) - SMILE.vixFrom;
    return base * (SMILE.level + SMILE.tilt * bounded + SMILE.curve * bounded ** 2 + SMILE.short * Math.exp(-days / SMILE.shortDays) + SMILE.vix * nervous);
};

const TICK = 0.05;
export const toTick = (price) => Math.max(TICK, Math.round(price / TICK) * TICK);

/** What an option would cost at a moment of the past, worked out from the index and the VIX */
export const estimateOption = ({ kind, strike, spot, vix, time, expiry, isTrading }) => {
    const days = daysLeft(time, expiry, isTrading);
    if (days <= 0) return { price: Math.max(0, kind === 'CE' ? spot - strike : strike - spot), delta: 0, gamma: 0, theta: 0, vega: 0, volatility: 0 };
    const forward = forwardOf(spot, time, expiry);
    const volatility = smileOf({ strike, forward, days, vix });
    const option = priceOption({ kind, strike, forward, days, volatility });
    return { ...option, price: toTick(option.price), volatility };
};

/**
 * The level that real options are priced from. It can be far from the index, and shows in what a call
 * costs more than the put of the same strike. `pairs` are [strike, price of the call, price of the
 * put]. Null without prices near the index.
 */
export const marketForward = (pairs, spot) => {
    const levels = pairs.filter(([, call, put]) => call && put).sort((a, b) => Math.abs(a[0] - spot) - Math.abs(b[0] - spot)).slice(0, 5)
        .map(([strike, call, put]) => strike + call - put).sort((a, b) => a - b);
    const middle = levels[Math.floor(levels.length / 2)];
    return middle && Math.abs(middle / spot - 1) < 0.03 ? middle : null; // Further away, some price must be old
};

/** The volatility that explains a price, or null if none does. `forward` is worked out from the index unless given. */
export const impliedVolatility = ({ price, kind, strike, spot, time, expiry, isTrading, forward = forwardOf(spot, time, expiry) }) => {
    const days = daysLeft(time, expiry, isTrading);
    const at = (volatility) => priceOption({ kind, strike, forward, days, volatility }).price;
    if (days <= 0 || !(price > at(0.01))) return null;
    let [low, high] = [0.01, 4];
    if (price >= at(high)) return null;
    for (let i = 0; i < 50; i++) {
        const middle = (low + high) / 2;
        if (at(middle) < price) low = middle;
        else high = middle;
    }
    return (low + high) / 2;
};

/** Risks of an option whose real price is known */
export const riskOf = (option) => {
    const volatility = impliedVolatility(option);
    if (!volatility) return null;
    const { kind, strike, spot, time, expiry, isTrading, forward = forwardOf(spot, time, expiry) } = option;
    const { delta, gamma, theta, vega } = priceOption({ kind, strike, forward, days: daysLeft(time, expiry, isTrading), volatility });
    return { delta, gamma, theta, vega, volatility };
};

/** What an order really gets: a little worse than the last price, as buyers and sellers are apart */
export const fillPrice = (price, side) => toTick(price + (side === 'buy' ? 1 : -1) * Math.max(TICK, price * 0.0015));

/** Costs of an order in rupees, about what a discount broker takes in 2026 */
export const chargesOf = ({ side, price, units }) => {
    const value = price * units;
    const brokerage = 20;
    const exchange = value * 0.0003553;
    const tax = side === 'sell' ? value * 0.0015 : 0; // Securities transaction tax, since April 2026
    const stamp = side === 'buy' ? value * 0.00003 : 0;
    const gst = (brokerage + exchange) * 0.18;
    return Math.round((brokerage + exchange + tax + stamp + gst) * 100) / 100;
};
