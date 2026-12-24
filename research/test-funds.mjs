/*
 * Tests the finder's rule for funds at every quarter since 2016, using only what was known then.
 *   node research/test-funds.mjs funds.ndjson
 *
 * The rule: the fund, and the middle one of the five oldest funds of its type, never fell more than the limit (month-end
 * prices, last ten years), and the fund made money in 90% of past holding periods. Judging the type
 * too keeps out young funds that only look safe because they haven't seen a crash.
 * Funds that closed count with their last NAV.
 */
import fs from 'fs';

const PERIODS = { months: [6, 36], short: [12, 36], medium: [36, 48], long: [60, 84] }; // Months held, months of history needed
const LIMITS = [2, 10, 20, 35, 100];
const TEN_YEARS = 120;
const FIRST = 2016 * 12;

const toIndex = (month) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1;
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const at = (values, share) => [...values].sort((a, b) => a - b)[Math.floor(share * (values.length - 1))];
const percent = (value) => Math.round(value * 1000) / 10;

const funds = fs.readFileSync(process.argv[2], 'utf8').trim().split('\n').map(line => JSON.parse(line)).flatMap(({ name, cat, m }) => {
    if (/sectoral|thematic/i.test(cat) || /\bfof\b|fund of funds?/i.test(`${name} ${cat}`)) return [];
    const navs = new Map(Object.entries(m).map(([month, nav]) => [toIndex(month), nav]));
    const months = [...navs.keys()].sort((a, b) => a - b);
    if (!months.length) return [];
    // Changes in face value, which would look like gains or losses
    if (months.some((month, i) => i && (navs.get(month) / navs.get(months[i - 1]) > 1.7 || navs.get(month) / navs.get(months[i - 1]) < 0.45))) return [];
    // Funds that own shares swing more than bonds and arbitrage, so they are also counted apart
    const shares = /equity|elss|hybrid|balanced|^growth$|index funds/i.test(cat) && !/arbitrage/i.test(cat)
        && !(/index funds/i.test(cat) && /sdl|gilt|bond|psu|g-?sec|crisil|liquid|debt/i.test(name));
    return [{ type: cat, shares, navs, first: months[0], last: months.at(-1) }];
});
const lastMonth = Math.max(...funds.map(fund => fund.last)) - 1; // The current month isn't complete

const worstFall = ({ navs }, from, to) => {
    let [peak, worst] = [0, 0];
    for (let month = from; month <= to; month++) {
        const nav = navs.get(month);
        if (!nav) continue;
        peak = Math.max(peak, nav);
        worst = Math.max(worst, 1 - nav / peak);
    }
    return worst * 100;
};

const madeMoney = ({ navs }, from, to, held) => {
    let [up, all] = [0, 0];
    for (let start = from; start + held <= to; start++) {
        const [bought, sold] = [navs.get(start), navs.get(start + held)];
        if (!bought || !sold) continue;
        all++;
        if (sold > bought) up++;
    }
    return all ? up / all : 0;
};

const results = {};
const summarize = (list, held) => {
    const growth = list.map(item => item.growth);
    const yearly = (share) => percent(at(growth, share) ** (12 / held) - 1);
    const moments = [...Map.groupBy(list, item => item.now).values()].filter(group => group.length >= 20).map(group => mean(group.map(item => Number(item.growth > 1))));
    return {
        cases: list.length,
        madeMoney: percent(mean(growth.map(value => Number(value > 1)))),
        worstTime: percent(Math.min(...moments)),
        fellFurther: percent(mean(list.map(item => Number(item.fellFurther)))),
        low: yearly(0.1), middle: yearly(0.5), high: yearly(0.9)
    };
};
for (const [period, [held, needed]] of Object.entries(PERIODS)) {
    const cases = Object.fromEntries(LIMITS.map(limit => [limit, []]));
    for (let now = FIRST; now + held <= lastMonth; now += 3) {
        const alive = funds.filter(fund => fund.navs.has(now) && fund.first <= now - 12)
            .map(fund => ({ fund, from: Math.max(fund.first, now - TEN_YEARS) }))
            .map(({ fund, from }) => ({ fund, from, fall: worstFall(fund, from, now) }));
        for (const members of Map.groupBy(alive, ({ fund }) => fund.type).values()) {
            // Everyone who started by the time the fifth one did, as many started in the same month
            const starts = members.map(({ fund }) => fund.first).sort((a, b) => a - b);
            const oldest = members.filter(({ fund }) => fund.first <= (starts[4] ?? starts.at(-1)));
            const typeFall = at(oldest.map(({ fall }) => fall), 0.5);
            for (const { fund, from, fall } of members) {
                if (fund.first > now - needed || madeMoney(fund, from, now, held) < 0.9) continue;
                const end = fund.navs.get(now + held) ?? fund.navs.get(fund.last);
                const growth = end / fund.navs.get(now);
                const nextFall = worstFall(fund, now, Math.min(now + held, fund.last));
                for (const limit of LIMITS) {
                    if (fall <= limit && typeFall <= limit) cases[limit].push({ now, shares: fund.shares, growth, fellFurther: nextFall > limit });
                }
            }
        }
    }
    results[period] = Object.fromEntries(Object.entries(cases).map(([limit, list]) =>
        [limit, { all: summarize(list, held), shares: summarize(list.filter(item => item.shares), held) }]));
}
console.log(JSON.stringify({ funds: funds.length, closedFunds: funds.filter(fund => fund.last < lastMonth - 1).length, results }));
