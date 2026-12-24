/*
 * How the finder's rules would have done in the past. Worked out once by the scripts in research/,
 * on 24 December 2026, and shown next to every result.
 */

/**
 * Funds that passed the finder's test at the time, checked every three months from 2016 to 2026.
 * By holding period, then by the largest fall allowed. `shares` counts only funds that own shares,
 * and is null with under 300 cases. All numbers except `cases` are percentages.
 *   madeMoney:   worth more at the end of the period
 *   worstTime:   the same, for funds chosen in the worst quarter
 *   fellFurther: fell past the limit during the period, by month-end prices
 *   low, middle, high: yearly return that 90%, 50% and 10% of them beat
 */
export const FUND_EVIDENCE = {
    funds: 1861,
    closedFunds: 555, // Funds that no longer exist are included, so failures aren't hidden
    from: 2016,
    to: 2026,
    results: {
        months: {
            2: {
                all: { cases: 6206, madeMoney: 98.6, worstTime: 82.8, fellFurther: 1.5, low: 3.7, middle: 6.8, high: 9.2 },
                shares: null
            },
            10: {
                all: { cases: 10074, madeMoney: 96, worstTime: 81.4, fellFurther: 0.5, low: 2.8, middle: 6.8, high: 10.7 },
                shares: { cases: 573, madeMoney: 87.8, worstTime: 54.2, fellFurther: 2.8, low: -0.4, middle: 7.7, high: 17 }
            },
            20: {
                all: { cases: 10634, madeMoney: 95.7, worstTime: 81.9, fellFurther: 0.1, low: 2.7, middle: 6.8, high: 11 },
                shares: { cases: 824, madeMoney: 87, worstTime: 45.5, fellFurther: 0.2, low: -0.6, middle: 7.6, high: 18.1 }
            },
            35: {
                all: { cases: 10912, madeMoney: 95.5, worstTime: 81.8, fellFurther: 0, low: 2.6, middle: 6.8, high: 11 },
                shares: { cases: 870, madeMoney: 85.9, worstTime: 43.2, fellFurther: 0, low: -1.2, middle: 7.6, high: 18.5 }
            },
            100: {
                all: { cases: 10932, madeMoney: 95.5, worstTime: 81.9, fellFurther: 0, low: 2.6, middle: 6.8, high: 11 },
                shares: { cases: 870, madeMoney: 85.9, worstTime: 43.2, fellFurther: 0, low: -1.2, middle: 7.6, high: 18.5 }
            }
        },
        short: {
            2: {
                all: { cases: 5786, madeMoney: 98.2, worstTime: 82.8, fellFurther: 3.3, low: 3.8, middle: 6.8, high: 8.8 },
                shares: null
            },
            10: {
                all: { cases: 10785, madeMoney: 96.8, worstTime: 80.6, fellFurther: 1.2, low: 2.5, middle: 6.8, high: 10.5 },
                shares: { cases: 921, madeMoney: 93.1, worstTime: 50, fellFurther: 6.5, low: 1.2, middle: 7.6, high: 14.7 }
            },
            20: {
                all: { cases: 12751, madeMoney: 94.5, worstTime: 73.2, fellFurther: 0.7, low: 1.8, middle: 6.8, high: 12 },
                shares: { cases: 2462, madeMoney: 85.9, worstTime: 30.4, fellFurther: 2.7, low: -2, middle: 7.9, high: 20.1 }
            },
            35: {
                all: { cases: 13845, madeMoney: 93.1, worstTime: 69.1, fellFurther: 0.1, low: 1.3, middle: 6.8, high: 12.7 },
                shares: { cases: 3378, madeMoney: 82.5, worstTime: 23.7, fellFurther: 0, low: -4, middle: 7.6, high: 22.7 }
            },
            100: {
                all: { cases: 13889, madeMoney: 93, worstTime: 68.9, fellFurther: 0, low: 1.2, middle: 6.8, high: 12.7 },
                shares: { cases: 3409, madeMoney: 82.3, worstTime: 23.7, fellFurther: 0, low: -4, middle: 7.6, high: 22.7 }
            }
        },
        medium: {
            2: {
                all: { cases: 3411, madeMoney: 98.4, worstTime: 95.3, fellFurther: 11.4, low: 4.1, middle: 6.4, high: 7.9 },
                shares: null
            },
            10: {
                all: { cases: 7073, madeMoney: 98.4, worstTime: 94.5, fellFurther: 3.7, low: 2.5, middle: 6.5, high: 9 },
                shares: { cases: 650, madeMoney: 99.2, worstTime: 96.7, fellFurther: 18.5, low: 3.8, middle: 8.6, high: 12 }
            },
            20: {
                all: { cases: 9589, madeMoney: 97.4, worstTime: 85.9, fellFurther: 14, low: 2.2, middle: 6.9, high: 12.9 },
                shares: { cases: 2585, madeMoney: 95.8, worstTime: 68.8, fellFurther: 45.4, low: 2.4, middle: 10.5, high: 19 }
            },
            35: {
                all: { cases: 13942, madeMoney: 95.9, worstTime: 77.1, fellFurther: 1.8, low: 2.2, middle: 7.7, high: 20.2 },
                shares: { cases: 6668, madeMoney: 93.6, worstTime: 57.1, fellFurther: 3.4, low: 2.2, middle: 13.7, high: 23.5 }
            },
            100: {
                all: { cases: 14184, madeMoney: 95.9, worstTime: 76.9, fellFurther: 0, low: 2.2, middle: 7.7, high: 20.5 },
                shares: { cases: 6886, madeMoney: 93.8, worstTime: 56.9, fellFurther: 0, low: 2.4, middle: 13.9, high: 24 }
            }
        },
        long: {
            2: {
                all: { cases: 693, madeMoney: 99.9, worstTime: 98.8, fellFurther: 3.3, low: 5.4, middle: 6.2, high: 6.8 },
                shares: null
            },
            10: {
                all: { cases: 1664, madeMoney: 99.8, worstTime: 99.1, fellFurther: 0.4, low: 1.5, middle: 6.2, high: 7.5 },
                shares: null
            },
            20: {
                all: { cases: 2006, madeMoney: 99.7, worstTime: 98.4, fellFurther: 4.8, low: 1.6, middle: 6.3, high: 10.6 },
                shares: { cases: 372, madeMoney: 98.7, worstTime: 90, fellFurther: 23.4, low: 3.4, middle: 9.9, high: 18.4 }
            },
            35: {
                all: { cases: 3409, madeMoney: 98.8, worstTime: 95.7, fellFurther: 0.1, low: 2.3, middle: 7.2, high: 20.9 },
                shares: { cases: 1676, madeMoney: 97.8, worstTime: 91, fellFurther: 0.3, low: 5.2, middle: 14.2, high: 24.1 }
            },
            100: {
                all: { cases: 3612, madeMoney: 98.9, worstTime: 95.7, fellFurther: 0, low: 2.4, middle: 7.4, high: 22.1 },
                shares: { cases: 1870, madeMoney: 98, worstTime: 91.7, fellFurther: 0, low: 5.7, middle: 14.9, high: 25.3 }
            }
        }
    }
};

/**
 * Within one type of equity fund, funds picked by past results did no better than the others
 * over the next three years. Percentages that beat the middle fund of their type.
 * Debt funds that had steadily beaten the others did keep doing better.
 */
export const PICKING_EVIDENCE = { pastWinners: 45, pastSteady: 41, debtConsistent: 62 };

/**
 * Shares chosen from the 500 most traded on NSE at the time, 2016 to 2026, against the average
 * of those 500. The best tenth by each rule. Companies that were delisted since are missing,
 * which makes all of these numbers look a little better than they were.
 */
export const STOCK_EVIDENCE = {
    from: 2016,
    to: 2026,
    everyone: { quarter: { rose: 53, fellHard: 10 }, year: { rose: 56, fellHard: 24 } },
    steady: { quarter: { rose: 58, fellHard: 3, extra: -0.7 }, year: { rose: 63, fellHard: 11, extra: -5.9 }, beatMiddle: 55 },
    trend: { quarter: { rose: 58, fellHard: 8, extra: 1.9 }, year: { rose: 60, fellHard: 18, extra: 3.9 }, beatMiddle: 55 }
};
