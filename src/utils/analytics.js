import { slicePeriod } from './history.js';

const DAY = 24 * 60 * 60;
const TRADING_DAYS = 252;

/** The deepest fall from a high point: { percent, from, to, recovered }. Times are in seconds, `recovered` null if it hasn't. */
export const maxDrawdown = (points) => {
    let [peak, worst] = [points[0], null];
    for (const point of points) {
        if (point[1] > peak[1]) peak = point;
        const percent = (point[1] / peak[1] - 1) * 100;
        if (!worst || percent < worst.percent) worst = { percent, from: peak[0], to: point[0], level: peak[1] };
    }
    if (!worst || worst.percent === 0) return null;
    const recovered = points.find(([time, value]) => time > worst.to && value >= worst.level);
    return { percent: worst.percent, from: worst.from, to: worst.to, recovered: recovered?.[0] ?? null };
};

/** How much daily returns vary, as a yearly percentage */
export const volatility = (points) => {
    if (points.length < 60) return null;
    const changes = points.slice(1).map(([, value], i) => value / points[i][1] - 1);
    const mean = changes.reduce((sum, c) => sum + c, 0) / changes.length;
    const variance = changes.reduce((sum, c) => sum + (c - mean) ** 2, 0) / (changes.length - 1);
    return Math.sqrt(variance * TRADING_DAYS) * 100;
};

/** Yearly return for every possible holding period of `years`, by end date: [[time, percent]] */
export const rollingReturns = (points, years) => {
    const length = years * 365.25 * DAY;
    const result = [];
    let start = 0;
    for (const [time, value] of points) {
        while (start + 1 < points.length && points[start + 1][0] <= time - length) start++;
        const [from, first] = points[start];
        // Skip dates without a price close to the start
        if (from > time - length || time - length - from > 10 * DAY) continue;
        result.push([time, ((value / first) ** (1 / years) - 1) * 100]);
    }
    return result;
};

export const summarizeRolling = (returns) => {
    if (!returns.length) return null;
    const values = returns.map(([, value]) => value).sort((a, b) => a - b);
    return {
        worst: values[0],
        best: values.at(-1),
        median: values[Math.floor(values.length / 2)],
        positive: (values.filter(value => value > 0).length / values.length) * 100
    };
};

/** Return in each calendar month and year: [{ year, months: [12 percentages or null], total }], newest first */
export const calendarReturns = (points) => {
    const monthEnds = new Map();
    for (const [time, value] of points) {
        const date = new Date(time * 1000);
        monthEnds.set(date.getUTCFullYear() * 12 + date.getUTCMonth(), value);
    }
    const years = new Map();
    for (const [month, value] of monthEnds) {
        const previous = monthEnds.get(month - 1);
        const year = Math.floor(month / 12);
        if (!years.has(year)) years.set(year, { year, months: Array(12).fill(null), total: null });
        if (previous) years.get(year).months[month % 12] = (value / previous - 1) * 100;
    }
    for (const row of years.values()) {
        const end = [...monthEnds].filter(([month]) => Math.floor(month / 12) === row.year).at(-1)[1];
        const before = monthEnds.get(row.year * 12 - 1);
        if (before) row.total = (end / before - 1) * 100;
    }
    return [...years.values()].reverse();
};

/** Several histories over their longest shared period, each as percent change from the start */
export const compareFrom = (histories, period) => {
    const start = Math.max(...histories.map(points => points[0]?.[0] ?? Infinity));
    const shared = histories.map(points => points.filter(([time]) => time >= start));
    if (shared.some(points => points.length < 2)) return null;
    return shared.map(points => {
        const part = slicePeriod(points, period);
        return part.map(([time, value]) => [time, (value / part[0][1] - 1) * 100]);
    });
};
