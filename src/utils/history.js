const MONTHS = { '1M': 1, '3M': 3, '6M': 6, '1Y': 12, '3Y': 36, '5Y': 60, '10Y': 120 };

/** Seconds timestamp for the start of a period that ends at `end`. */
const startOf = (period, end) => {
    if (period === '1W') return end - 7 * 24 * 60 * 60;
    const date = new Date(end * 1000);
    const day = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() - MONTHS[period]);
    const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    date.setUTCDate(Math.min(day, lastDay));
    return date / 1000;
};

/** Points are [seconds, value], oldest first. Returns those in the period, starting at or just before it. */
export const slicePeriod = (points, period) => {
    if (period === 'All' || !points.length) return points;
    const start = startOf(period, points.at(-1)[0]);
    const first = points.findLastIndex(([time]) => time <= start);
    return points.slice(Math.max(0, first));
};

/** Whether there is enough history to fill the period */
export const coversPeriod = (points, period) => {
    if (points.length < 2) return false;
    // A few days' slack: five years of prices often start just after a holiday
    return period === 'All' || points[0][0] <= startOf(period, points.at(-1)[0]) + 5 * 24 * 60 * 60;
};

export const changePercent = (points) =>
    (points.length > 1 ? (points.at(-1)[1] / points[0][1] - 1) * 100 : null);
