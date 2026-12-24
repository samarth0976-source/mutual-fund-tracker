const DAY = 24 * 60 * 60;
const MONTH = 30.4375 * DAY;
const TEN_YEARS = 120 * MONTH;

/** How long the money stays invested, in months, for each answer. The shorter end, to be careful. */
export const HOLDING_MONTHS = { months: 6, short: 12, medium: 36, long: 60 };

const round = (value, digits = 1) => Number(value.toFixed(digits));

/** Returns, in percent and per year from one year on, for every start date in the history */
const rolling = (points, months) => {
    const length = months * MONTH;
    const results = [];
    let start = 0;
    for (const [time, value] of points) {
        while (start + 1 < points.length && points[start + 1][0] <= time - length) start++;
        const [from, first] = points[start];
        if (from > time - length || time - length - from > 10 * DAY) continue;
        const growth = value / first;
        results.push(((months > 12 ? growth ** (12 / months) : growth) - 1) * 100);
    }
    return results.sort((a, b) => a - b);
};

/** The deepest fall from a high point, as a positive percentage */
export const worstFall = (points) => {
    let [peak, worst] = [0, 0];
    for (const [, value] of points) {
        peak = Math.max(peak, value);
        worst = Math.max(worst, 1 - value / peak);
    }
    return worst * 100;
};

/** Percentage change in each of the last 36 full months, oldest first. Null with a shorter history. */
export const monthlyReturns = (points) => {
    const ends = new Map();
    for (const [time, value] of points) {
        const date = new Date(time * 1000);
        ends.set(date.getUTCFullYear() * 12 + date.getUTCMonth(), value);
    }
    const current = Math.max(...ends.keys());
    const values = Array.from({ length: 37 }, (_, i) => ends.get(current - 37 + i));
    return values.every(Boolean) ? values.slice(1).map((value, i) => round((value / values[i] - 1) * 100, 2)) : null;
};

/**
 * What the finder needs to know about a fund or ETF, from its last ten years of daily prices:
 * [[seconds, price]], oldest first. Null if there is less than a year of them.
 */
export const measure = (history) => {
    const end = history.at(-1)?.[0];
    const points = history.filter(([time]) => time >= end - TEN_YEARS);
    if (points.length < 200 || end - points[0][0] < 12 * MONTH) return null;

    const holding = {};
    for (const [name, months] of Object.entries(HOLDING_MONTHS)) {
        const results = rolling(points, months);
        if (results.length < 100) continue;
        const at = (share) => round(results[Math.floor(share * (results.length - 1))]);
        holding[name] = {
            positive: round((results.filter(value => value > 0).length / results.length) * 100),
            worst: at(0), low: at(0.1), middle: at(0.5), high: at(0.9)
        };
    }
    return {
        years: round((end - history[0][0]) / (12 * MONTH)),
        lastDate: end,
        fall: round(worstFall(points)),
        holding,
        months: monthlyReturns(points)
    };
};

/** How often each fund beat the average of its type in the last 36 months, as a percentage. `items` is [{ code, type, months }]. */
export const consistency = (items) => {
    const result = new Map();
    for (const group of Map.groupBy(items.filter(item => item.months), item => item.type).values()) {
        const averages = group[0].months.map((_, i) => group.reduce((sum, item) => sum + item.months[i], 0) / group.length);
        for (const { code, months } of group) result.set(code, Math.round((months.filter((value, i) => value > averages[i]).length / months.length) * 100));
    }
    return result;
};

/** For shares, from weekly closing prices, oldest first: how much they move, and the yearly high. Null if a year is missing. */
export const measureStock = (closes) => {
    if (closes.length < 53) return null;
    const year = closes.slice(-53);
    const changes = year.slice(1).map((value, i) => value / year[i] - 1);
    // Moves this large are splits that weren't adjusted for, or shares that hardly trade
    if (changes.some(change => change > 0.9 || change < -0.55)) return null;
    const mean = changes.reduce((sum, c) => sum + c, 0) / changes.length;
    const deviation = Math.sqrt(changes.reduce((sum, c) => sum + (c - mean) ** 2, 0) / changes.length);
    return { deviation: round(deviation * 100, 2), high: Math.max(...year.slice(1)), fall: round(worstFall(year.map((value, i) => [i, value]))) };
};
