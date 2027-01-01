import { checkForecast, forecastNext, minuteOf, STEP } from '../../lib/candles.js';
import { keyOf, makeOrder, readAccount, valueAccount, whyNot } from '../../lib/desk.js';
import { findTrades } from './coach.js';
import { estimateOption, fillPrice, LOT, STRIKE_STEP, toTick } from '../../lib/options.js';

/** Steps in which a past candle is drawn again */
export const TICKS = 12;

/**
 * Where the price is at a step of a candle. Only its four prices are known, so the way between them is
 * made up. Whether the low or the high comes first is as good as random, so that it gives nothing away.
 */
export const priceAt = ([time, open, high, low, close], tick) => {
    const lowFirst = Math.floor(time / STEP) * 2654435761 % 4294967296 < 2147483648;
    const stops = [open, lowFirst ? low : high, lowFirst ? high : low, close];
    const place = (Math.min(tick, TICKS) / TICKS) * 3;
    const part = Math.min(2, Math.floor(place));
    return stops[part] + (stops[part + 1] - stops[part]) * (place - part);
};

/** The candle as it looks at a step, or null before it has started */
export const candleAt = (candle, tick) => {
    if (tick <= 0) return null;
    const prices = Array.from({ length: tick + 1 }, (_, i) => priceAt(candle, i));
    return [candle[0], candle[1], Math.max(...prices), Math.min(...prices), tick >= TICKS ? candle[4] : prices.at(-1)];
};

// ===== The guessing game =====

export const NEW_GAME = { call: null, last: null, you: { right: 0, total: 0 }, model: { right: 0, total: 0 }, streak: 0 };

/** Counts a call once its candle has closed. The model's guess counts only where someone made one too. */
export const finishCall = (game, forecast, candle) => {
    if (!game.call || !forecast) return { ...game, call: null };
    const close = candle[4];
    if (close === forecast.from) return { ...game, call: null, last: null }; // Neither up nor down
    const wentUp = close > forecast.from;
    const isRight = (game.call === 'up') === wentUp;
    const { isRight: modelRight } = checkForecast(forecast, candle);
    return {
        call: null, last: { isRight, wentUp }, streak: isRight ? game.streak + 1 : 0,
        you: { right: game.you.right + isRight, total: game.you.total + 1 },
        model: modelRight === null ? game.model : { right: game.model.right + modelRight, total: game.model.total + 1 }
    };
};

// ===== Living through a past day =====

/** A new session on a day from the server, before trading starts */
export const startReplay = () => ({ index: 0, tick: 0, orders: [], exits: {}, marks: [], track: [[0, 0]], ranges: new Map(), forecast: null, game: NEW_GAME, isDone: false });

/** What the clock, the index and the VIX say at this moment of the session */
export const readMoment = (day, { index, tick }) => {
    const { candles, vix } = day;
    const isOver = index >= candles.length;
    const candle = candles[Math.min(index, candles.length - 1)];
    return {
        time: isOver ? candle[0] + STEP : candle[0] + (tick / TICKS) * STEP,
        spot: isOver ? candle[4] : tick ? priceAt(candle, tick) : index ? candles[index - 1][4] : candle[1],
        vix: vix[Math.max(0, index - 1)] ?? vix.find(Boolean)
    };
};

const isTradingOn = (day) => (day.dates ??= new Set(day.calendar), (date) => day.dates.has(date));

/**
 * How far real prices of an option were from the estimates, whenever a candle of the day closed. Null
 * without real prices. When it didn't trade, the difference stays as it was.
 */
const findGaps = (day, { kind, strike, expiry }) => {
    const gaps = (day.gaps ??= new Map());
    const key = `${expiry}:${strike}:${kind}`;
    if (gaps.has(key)) return gaps.get(key);
    const real = day.options?.find(item => item.expiry === expiry);
    const place = real && (strike - real.first) / STRIKE_STEP;
    const found = (real?.slots || []).map(slot => {
        const price = slot?.[kind][place];
        return price ? price - estimateOption({ kind, strike, expiry, spot: slot.spot, vix: slot.vix, time: slot.time, isTrading: isTradingOn(day) }).price : null;
    });
    let last = found.find(gap => gap !== null) ?? null;
    const result = last === null ? null : found.map(gap => (last = gap ?? last));
    gaps.set(key, result);
    return result;
};

/** Whether the prices of an expiry are real ones on this day */
export const hasRealPrices = (day, expiry) => (day.options?.find(item => item.expiry === expiry)?.slots.filter(Boolean).length || 0) >= day.candles.length - 5;

/**
 * An option at this moment. Real prices are known for the end of each candle, and its way between them
 * follows the index. Without them it is worked out from the index and the VIX.
 */
export const quote = (day, state, option) => {
    const estimate = estimateOption({ ...option, ...readMoment(day, state), isTrading: isTradingOn(day) });
    const gaps = findGaps(day, option);
    if (!gaps) return estimate;
    const [before, after] = [gaps[state.index], gaps[Math.min(state.index + 1, gaps.length - 1)]];
    return { ...estimate, price: toTick(estimate.price + before + (after - before) * (state.tick / TICKS)) };
};

export const readMoney = (day, state) => valueAccount(readAccount(state.orders), position => quote(day, state, position).price, readMoment(day, state).spot);

/** Whether trading is stopped for everyone at this moment, as after a fall of 10% */
export const isHalted = (day, { index }) => Boolean(day.candles[index]) && day.candles[index][2] === day.candles[index][3];

/** Places orders together, or returns why not as { error } */
export const placeOrders = (day, state, legs, exits = null) => {
    if (isHalted(day, state)) return { error: 'Trading is stopped for everyone' };
    const { time, spot } = readMoment(day, state);
    const orders = [...state.orders];
    const batch = orders.length; // Orders placed together are one trade
    // Bought options first, as they lower the money that sold ones need
    for (const { side, kind, strike, expiry, units, reason } of [...legs].sort((a, b) => (a.side === 'buy' ? 0 : 1) - (b.side === 'buy' ? 0 : 1))) {
        const order = makeOrder({ kind, strike, expiry, side, units, price: fillPrice(quote(day, state, { kind, strike, expiry }).price, side), time });
        const error = whyNot(orders, order, spot);
        if (error) return { error };
        orders.push({ ...order, reason, batch, stop: Boolean(exits?.stop), target: Boolean(exits?.target) });
    }
    const candle = day.candles[Math.min(state.index, day.candles.length - 1)][0];
    const next = { ...state, orders, marks: [...state.marks, ...legs.map(({ side }) => ({ time: candle, side }))] };
    if (exits && (exits.stop || exits.target)) next.exits = { ...state.exits, [keyOf(legs[0])]: exits };
    return next;
};

const closing = (position, reason) => ({ ...position, side: position.units > 0 ? 'sell' : 'buy', units: Math.abs(position.units), reason });

/** Which open positions have reached their stop-loss or target. `open` have a price. */
export const findExits = (open, exits) => open.flatMap(position => {
    const { stop, target } = exits[position.key] || {};
    if (position.price === null) return [];
    const isBought = position.units > 0;
    if (stop && (isBought ? position.price <= stop : position.price >= stop)) return [closing(position, 'stop-loss')];
    if (target && (isBought ? position.price >= target : position.price <= target)) return [closing(position, 'target')];
    return [];
});

export const closePositions = (day, state, positions, reason) => (positions.length ? placeOrders(day, state, positions.map(position => closing(position, reason))) : state);

/** One step further. Candles close, calls are counted, and stop-losses and targets are kept. */
export const advance = (day, state, model) => {
    if (state.isDone) return state;
    let next = { ...state, tick: state.tick + 1 };
    if (next.tick >= TICKS) {
        const candle = day.candles[state.index];
        const seen = day.candles.slice(0, state.index + 1);
        next = { ...next, index: state.index + 1, tick: 0, game: finishCall(state.game, state.forecast, candle), forecast: forecastNext(seen, day.sizes, model) };
        if (next.forecast) next.ranges = new Map(state.ranges).set(next.forecast.time, next.forecast);
    }
    if (Object.keys(next.exits).length && !isHalted(day, next)) {
        const reached = findExits(readMoney(day, next).open, next.exits);
        if (reached.length) next = placeOrders(day, next, reached);
    }
    if (next.index >= day.candles.length) {
        next = { ...closePositions(day, next, readAccount(next.orders).open, 'end of the day'), isDone: true, forecast: null };
    }
    if (next.tick === 0) next.track = [...next.track, [next.index, readMoney(day, next).gain]];
    return next;
};

export const unitsOf = (lots) => lots * LOT;

/** A finished day, as the coach and the account keep it */
export const describeSession = (day, state) => {
    const money = readMoney(day, state);
    const trades = findTrades(state.orders).map(({ flows, ...trade }) => {
        // What it was worth whenever a candle closed while it was open, to see how good it once looked
        let peak = 0;
        for (let index = 0; index < day.candles.length; index++) {
            const { time } = readMoment(day, { index, tick: 0 });
            if (time < flows[0].time || time > flows.at(-1).time) continue;
            const open = new Map();
            let value = 0;
            for (const { option, change, price, time: when } of flows) {
                if (when > time) break;
                value -= change * price;
                const key = keyOf(option);
                open.set(key, { option, units: (open.get(key)?.units || 0) + change });
            }
            for (const { option, units } of open.values()) if (units) value += units * quote(day, { index, tick: 0 }, option).price;
            peak = Math.max(peak, value);
        }
        return { ...trade, opened: minuteOf(flows[0].time), closed: minuteOf(flows.at(-1).time), peak: Math.round(Math.max(peak, trade.gain + trade.charges) * 100) / 100 };
    });
    return {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`, at: Date.now(), date: day.date, gain: money.gain, charges: money.charges,
        orders: state.orders.length, calls: state.game.you, trades: trades.slice(0, 200)
    };
};
