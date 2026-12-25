/*
 * How the app's rules did in the past, from research/test-fund-ranking.py. The results for shares and
 * for whole plans are in lib/models/, written by research/train-shares.py and research/mixes.py.
 */

/**
 * The three best and worst ranked funds of each type at every quarter from 2016 to 2026, closed funds
 * included. `beat` is how often, in percent, they did better than most funds of their type afterwards,
 * and `extra` how much more a year they returned than the average one.
 */
export const FUND_RANKING_EVIDENCE = {
    from: 2016, to: 2026,
    shares: { best: { year: { beat: 60, extra: 1.05 }, threeYears: { beat: 56, extra: 0.55 } }, worst: { year: { beat: 47, extra: -0.93 }, threeYears: { beat: 48, extra: -0.63 } } },
    mixed: { best: { year: { beat: 59, extra: 0.82 }, threeYears: { beat: 66, extra: 0.99 } }, worst: { year: { beat: 45, extra: -0.47 }, threeYears: { beat: 41, extra: -0.68 } } },
    bonds: { best: { year: { beat: 72, extra: 0.39 }, threeYears: { beat: 72, extra: 0.5 } }, worst: { year: { beat: 25, extra: -0.96 }, threeYears: { beat: 23, extra: -1.09 } } }
};
