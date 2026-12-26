const round = (value) => Math.round(value * 100) / 100;
/** The day in India, as YYYY-MM-DD */
export const dayInIndia = (now = Date.now()) => new Date(now).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/** A share or ETF by its exact symbol, with daily prices. Null if there are none. */
export const readPrices = async (market, symbol) => {
    const security = typeof symbol === 'string' && symbol ? await market.findSecurity(symbol.slice(0, 50)) : null;
    if (!security || security.symbol !== symbol) return null;
    const { candles, splits } = await market.getCandles(security);
    return candles.length ? { security, candles, splits } : null;
};

/**
 * Whether a share reached someone's target or stop-loss after the day they saved the plan.
 * `candles` are daily [seconds, open, high, low, close], and `current` is the latest price, which can be
 * newer. If both were reached on one day, the stop-loss counts, because daily prices don't show which
 * came first.
 */
export const checkPlan = ({ date, target, stop }, { candles, splits = [], current = null }, now = Date.now()) => {
    const savedAt = Date.parse(`${date}T18:30:00Z`) / 1000; // Midnight in India, after that day's trading
    // Prices are adjusted for later splits, so the plan's prices have to be as well
    const ratio = splits.filter(split => split.time > savedAt).reduce((product, split) => product * split.ratio, 1);
    const [low, high] = [round(stop / ratio), round(target / ratio)];
    for (const [time, , highest, lowest] of candles) {
        if (time < savedAt) continue;
        const day = new Date(time * 1000).toISOString().slice(0, 10);
        if (lowest <= low) return { status: 'stop', reachedOn: day };
        if (highest >= high) return { status: 'target', reachedOn: day };
    }
    if (current && now / 1000 >= savedAt) {
        if (current <= low) return { status: 'stop', reachedOn: dayInIndia(now) };
        if (current >= high) return { status: 'target', reachedOn: dayInIndia(now) };
    }
    return { status: 'open', reachedOn: null };
};
