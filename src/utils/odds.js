/**
 * What would have happened with a target and a stop-loss, bought at the close of every past day.
 * `candles` are daily [seconds, open, high, low, close]. `target` and `stop` are percentages.
 *
 * It is careful: if both were reached on the same day, the stop-loss counts. If the price opened
 * below the stop-loss, the sale is at that lower price, as it would be in real life.
 */
export const testPlan = (candles, { target, stop, days }) => {
    const result = { target: 0, stop: 0, neither: 0, tries: 0, average: 0, holding: 0 };
    for (let start = 0; start + days < candles.length; start++) {
        const bought = candles[start][4];
        const [high, low] = [bought * (1 + target / 100), bought * (1 - stop / 100)];
        let [outcome, sold] = ['neither', candles[start + days][4]];
        for (let day = start + 1; day <= start + days; day++) {
            const [, open, highest, lowest] = candles[day];
            if (lowest <= low) {
                [outcome, sold] = ['stop', Math.min(open, low)];
                break;
            }
            if (highest >= high) {
                [outcome, sold] = ['target', Math.max(open, high)];
                break;
            }
        }
        result[outcome]++;
        result.tries++;
        result.average += sold / bought - 1;
        result.holding += candles[start + days][4] / bought - 1;
    }
    if (!result.tries) return null;
    const share = (value) => (value / result.tries) * 100;
    return {
        tries: result.tries, target: share(result.target), stop: share(result.stop), neither: share(result.neither),
        average: share(result.average), holding: share(result.holding)
    };
};

/** How far the price ordinarily moves, up or down, in this many trading days, as a percentage */
export const usualMove = (candles, days) => {
    const moves = candles.slice(days).map(([, , , , close], i) => Math.abs(close / candles[i][4] - 1) * 100).sort((a, b) => a - b);
    return moves.length ? moves[Math.floor(moves.length / 2)] : null;
};
