const DAY_SECONDS = 24 * 60 * 60;

/** The last point on or before the same calendar date `months` ago. Null if history starts later. */
const pointBefore = (history, months) => {
    const date = new Date(history.at(-1).time * 1000);
    const day = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() - months);
    // 31 March minus a month is the last day of February
    const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    date.setUTCDate(Math.min(day, lastDay));

    const point = history.findLast(p => p.time <= date / 1000);
    // A long gap in the data would make the period misleading
    return point && date / 1000 - point.time <= 15 * DAY_SECONDS ? point : null;
};

const round = (value) => Math.round(value * 100) / 100;

/**
 * Returns in percent from daily prices, oldest first: [{ time, value }].
 * Periods over a year are per year, as fund returns are normally quoted.
 */
export const calculateReturns = (history) => {
    const over = (months) => {
        const start = history.length ? pointBefore(history, months) : null;
        if (!start) return null;
        const growth = history.at(-1).value / start.value;
        return round(((months > 12 ? growth ** (12 / months) : growth) - 1) * 100);
    };
    const [previous, last] = history.slice(-2);
    return {
        return1d: last ? round((last.value / previous.value - 1) * 100) : null,
        return6m: over(6),
        return1y: over(12),
        return3y: over(36),
        return5y: over(60)
    };
};
