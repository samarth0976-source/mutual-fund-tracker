/*
 * The forecast of the next 5-minute NIFTY candle. It works out the same facts as
 * research/next-candle.py, which trained and tested it. Used by the server and in the browser.
 * A candle is [seconds, open, high, low, close].
 */
export const OPENS = 9 * 60 + 15; // Minutes after midnight in India
export const CLOSES = 15 * 60 + 30;
export const STEP = 300; // Seconds
export const CANDLES_A_DAY = (CLOSES - OPENS) / 5;
const INDIA = 5.5 * 60 * 60;
const USUAL_DAYS = 20;
const TINY = 0.005;

export const minuteOf = (time) => Math.floor(((time + INDIA) % 86400) / 60);
export const dateOf = (time) => new Date((time + INDIA) * 1000).toISOString().slice(0, 10);
/** Seconds at which a date's trading starts */
export const openingOf = (date) => Date.parse(`${date}T00:00:00Z`) / 1000 - INDIA + OPENS * 60;
export const isWeekday = (date) => ![0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay());

/**
 * The minute at which normal trading ends. From 3 August to 4 December 2026 it ended at 3:15 pm, and an
 * auction set the last price. Since then the auction comes after 3:30 pm.
 */
export const endOf = (date) => (date >= '2026-08-03' && date <= '2026-12-04' ? CLOSES - 15 : CLOSES);

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
export const sizeOf = ([, , high, low]) => Math.log(high / low) * 100;

/** Drops what isn't a candle of normal trading, such as those of an auction */
export const cleanCandles = (candles) => candles.filter(([time, open, high, low, close]) => {
    const minute = minuteOf(time);
    return minute >= OPENS && minute < endOf(dateOf(time)) && minute % 5 === 0 && low > 0 && high >= low && open && close;
});

/**
 * What the sizes of earlier days say: how large candles usually are at each time of day, and how
 * large they were the day before. `days` are lists of candles, oldest first.
 */
export const learnSizes = (days) => {
    const recent = days.slice(-USUAL_DAYS).map(day => new Map(day.map(candle => [minuteOf(candle[0]), sizeOf(candle)])));
    const usual = {};
    for (let minute = OPENS; minute < CLOSES; minute += 5) {
        const sizes = recent.map(day => day.get(minute)).filter(size => size !== undefined);
        if (sizes.length >= 8) usual[minute] = mean(sizes);
    }
    return { usual, before: days.length ? mean(days.at(-1).map(sizeOf)) : null };
};

/** The facts for the size, and for the guess of the direction, once the last of `candles` has closed. All are of one day. */
export const describeCandles = (candles, { usual, before }) => {
    const last = candles.at(-1);
    const [time, open, high, low, close] = last;
    const sizes = candles.map(sizeOf);
    const recent = (count) => mean(sizes.slice(-count));
    const unit = recent(12);
    const move = (from, to = candles.length - 1) => (from >= 0 ? (Math.log(candles[to][4] / candles[from][4]) * 100) / unit : null);
    const at = (back) => candles.length - 1 - back;
    const range = high - low + 1e-9;
    const relative = (price) => (Math.log(close / price) * 100) / unit;
    return {
        clock: minuteOf(time), range1: sizes.at(-1), range3: recent(3), range12: unit, usual: usual[minuteOf(time) + 5] ?? null, before,
        move1: move(at(1)), move2: move(at(2), at(1)), move3: move(at(3), at(2)),
        body: (close - open) / range, upper: (high - Math.max(open, close)) / range, lower: (Math.min(open, close) - low) / range,
        half_hour: move(at(6)), since_open: relative(candles[0][1]),
        from_high: relative(Math.max(...candles.map(candle => candle[2]))), from_low: relative(Math.min(...candles.map(candle => candle[3])))
    };
};

const WARM_UP = 12;

/** What a decision tree says. A branch is [fact, limit, up to the limit, above it], and ends in a number. */
const follow = (tree, names, facts) => {
    let node = tree;
    while (Array.isArray(node)) node = facts[names[node[0]]] <= node[1] ? node[2] : node[3];
    return node;
};

/**
 * What to expect of the candle after the last of `candles`. `model` is lib/models/candles.json.
 * Prices are in index points. `chance` is how likely it is to close higher, from 0 to 1, and null in
 * the first hour. Null at the end of a day, or without enough earlier days.
 */
export const forecastNext = (candles, before, model) => {
    if (!candles.length || minuteOf(candles.at(-1)[0]) + 5 >= endOf(dateOf(candles.at(-1)[0]))) return null;
    const facts = describeCandles(candles, before);
    const { size, lean } = model;
    if (size.facts.some(name => facts[name] === null || !Number.isFinite(facts[name]))) return null;
    const expected = Math.exp(size.start + size.facts.reduce((sum, name, i) => sum + size.weights[i] * Math.log(facts[name] + TINY), 0));
    const close = candles.at(-1)[4];
    const at = (percent) => close * Math.exp(percent / 100);
    const { up, down, close: closes } = size.levels;
    return {
        time: candles.at(-1)[0] + STEP, from: close, size: expected, points: at(expected) - close,
        high: at(up['0.5'] * expected), low: at(-down['0.5'] * expected),
        highest: at(up['0.9'] * expected), lowest: at(-down['0.9'] * expected),
        closeLow: at(closes['0.1'] * expected), closeHigh: at(closes['0.9'] * expected),
        chance: candles.length > WARM_UP ? 1 / (1 + Math.exp(-lean.trees.reduce((sum, tree) => sum + follow(tree, lean.facts, facts), 0))) : null
    };
};

/** What options that end on this day are settled at: about the average of the last half hour. `candles` are the whole day. */
export const settlementOf = (candles) => mean(candles.filter(([time]) => minuteOf(time) >= CLOSES - 30).map(([, , high, low, close]) => (high + low + close) / 3));

/** How a forecast turned out: whether the close was in its range, and whether the direction was right (null without a guess or a move) */
export const checkForecast = ({ from, closeLow, closeHigh, chance }, [, , , , close]) => ({
    inRange: close >= closeLow && close <= closeHigh,
    isRight: chance === null || close === from ? null : (chance > 0.5) === (close > from)
});
