/**
 * Whether a share reached someone's target or stop-loss after the day they saved the plan.
 * `candles` are daily [seconds, open, high, low, close]. If both were reached on one day,
 * the stop-loss counts, because daily prices don't show which came first.
 */
export const checkPlan = ({ date, target, stop }, { candles, splits = [] }) => {
    const savedAt = Date.parse(`${date}T18:30:00Z`) / 1000; // Midnight in India, after that day's trading
    // Prices are adjusted for later splits, so the plan's prices have to be as well
    const ratio = splits.filter(split => split.time > savedAt).reduce((product, split) => product * split.ratio, 1);
    for (const [time, , high, low] of candles) {
        if (time < savedAt) continue;
        const day = new Date(time * 1000).toISOString().slice(0, 10);
        if (low <= stop / ratio) return { status: 'stop', reachedOn: day };
        if (high >= target / ratio) return { status: 'target', reachedOn: day };
    }
    return { status: 'open', reachedOn: null };
};
