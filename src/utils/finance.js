/** Monthly rate that grows to `yearly` percent over twelve months */
const monthlyRate = (yearly) => (1 + yearly / 100) ** (1 / 12) - 1;

/**
 * Month-by-month growth of a SIP, paid at the start of each month and raised by `stepUp` percent a year.
 * Returns one row per year: { year, invested, value }.
 */
export const projectSip = ({ monthly, years, rate, stepUp = 0, initial = 0 }) => {
    const r = monthlyRate(rate);
    let [value, invested, payment] = [initial, initial, monthly];
    const rows = [{ year: 0, invested, value }];
    for (let year = 1; year <= years; year++) {
        for (let month = 0; month < 12; month++) {
            value = (value + payment) * (1 + r);
            invested += payment;
        }
        payment *= 1 + stepUp / 100;
        rows.push({ year, invested, value });
    }
    return rows;
};

/** The first monthly amount that reaches `target`, with a yearly step-up. Zero if existing savings are enough. */
export const monthlyForGoal = ({ target, years, rate, stepUp = 0, initial = 0 }) => {
    const missing = target - initial * (1 + rate / 100) ** years;
    if (missing <= 0) return 0;
    // The result grows in proportion to the payment, so one rupee is enough to measure it
    return missing / projectSip({ monthly: 1, years, rate, stepUp }).at(-1).value;
};

/**
 * Taking money out every month from an invested amount.
 * `lastsMonths` is null when the money outlives the period.
 */
export const projectWithdrawals = ({ amount, monthly, years, rate }) => {
    const r = monthlyRate(rate);
    let [value, withdrawn, lastsMonths] = [amount, 0, null];
    const rows = [{ year: 0, withdrawn, value }];
    for (let month = 1; month <= years * 12; month++) {
        value *= 1 + r;
        const taken = Math.min(monthly, value);
        value -= taken;
        withdrawn += taken;
        if (taken < monthly && lastsMonths === null) lastsMonths = month - 1;
        if (month % 12 === 0) rows.push({ year: month / 12, withdrawn, value });
    }
    return { rows, lastsMonths };
};

/** What `amount` rupees will be worth in today's money */
export const afterInflation = (amount, years, inflation) => amount / (1 + inflation / 100) ** years;

/** The same day in later months. The 31st becomes the last day of shorter months. */
const addMonths = (time, months) => {
    const date = new Date(time * 1000);
    const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months + 1, 0)).getUTCDate();
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, Math.min(date.getUTCDate(), lastDay)) / 1000;
};

/**
 * What a past investment would be worth, from real prices: [[seconds, price]], oldest first.
 * `mode` is "sip" for `amount` every month, or "once". Null if the prices don't go back `years`.
 */
export const backtest = ({ history, amount, years, mode }) => {
    if (history.length < 2) return null;
    const start = addMonths(history.at(-1)[0], -12 * years);
    if (history[0][0] > start + 7 * 24 * 60 * 60) return null;

    const payments = mode === 'sip' ? Array.from({ length: 12 * years }, (_, i) => addMonths(start, i)) : [start];
    let [units, invested, next] = [0, 0, 0];
    const [value, paid] = [[], []];
    for (const [time, price] of history) {
        if (time < start) continue;
        while (next < payments.length && payments[next] <= time) {
            units += amount / price;
            invested += amount;
            next++;
        }
        value.push([time, units * price]);
        paid.push([time, invested]);
    }
    return { value, paid, invested, current: value.at(-1)[1] };
};
