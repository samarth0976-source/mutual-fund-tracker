/*
 * Tests the finder's rules for shares since 2016, using only what was known then.
 *   node research/test-stocks.mjs stocks.ndjson
 *
 * Every quarter: the 500 shares with the most money traded in the last half year, and the best
 * tenth of them by each rule, against the average of all 500. Shares that were delisted since
 * aren't in the data, which makes every number look a little better than it was.
 */
import fs from 'fs';

const WEEK = 7 * 24 * 60 * 60;
const UNIVERSE = 500;
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const deviation = (values) => Math.sqrt(mean(values.map(value => (value - mean(values)) ** 2)));
const percent = (value) => Math.round(value * 1000) / 10;

const stocks = fs.readFileSync(process.argv[2], 'utf8').trim().split('\n').map(line => new Map(JSON.parse(line).w
    .map(([time, close, adjusted, volume]) => [Math.floor((time + 3 * 24 * 60 * 60) / WEEK), { price: adjusted || close, close, volume: volume || 0 }])));
const priceAt = (stock, week) => (stock.get(week) ?? stock.get(week - 1))?.price;

/** The last 52 weekly changes. Null if some are missing or are splits that weren't adjusted for. */
const lastYear = (stock, week) => {
    const changes = Array.from({ length: 52 }, (_, i) => priceAt(stock, week - 51 + i) / priceAt(stock, week - 52 + i) - 1);
    return changes.every(change => change <= 0.9 && change >= -0.55) ? changes : null;
};

const RULES = {
    steady: (stock, week, changes) => -deviation(changes),
    trend: (stock, week) => priceAt(stock, week) / Math.max(...Array.from({ length: 52 }, (_, i) => priceAt(stock, week - i)))
};

let [first, last] = [Infinity, 0];
for (const stock of stocks) for (const week of stock.keys()) [first, last] = [Math.min(first, week), Math.max(last, week)];
last--; // This week isn't complete

for (const [name, held, step] of [['quarter', 13, 4], ['year', 52, 13]]) {
    const results = { everyone: [], steady: [], trend: [] };
    for (let now = first + 54; now + held <= last; now += step) {
        const universe = stocks.filter(stock => stock.has(now) && priceAt(stock, now - 52)).map(stock => {
            let traded = 0;
            for (let week = now - 25; week <= now; week++) traded += (stock.get(week)?.close || 0) * (stock.get(week)?.volume || 0);
            return { stock, traded };
        }).sort((a, b) => b.traded - a.traded).slice(0, UNIVERSE).flatMap(({ stock }) => {
            const changes = lastYear(stock, now);
            let end = now + held;
            while (!priceAt(stock, end)) end--;
            const result = priceAt(stock, end) / priceAt(stock, now) - 1;
            return changes && result > -0.98 && result < 9 ? [{ stock, changes, result }] : [];
        });
        const average = mean(universe.map(item => item.result));
        const middle = universe.map(item => item.result).sort((a, b) => a - b)[universe.length >> 1];
        const add = (list, picks) => list.push({
            rose: mean(picks.map(p => Number(p.result > 0))), fellHard: mean(picks.map(p => Number(p.result < -0.2))),
            extra: mean(picks.map(p => p.result)) - average, beatMiddle: mean(picks.map(p => Number(p.result > middle)))
        });
        add(results.everyone, universe);
        for (const [rule, score] of Object.entries(RULES)) {
            add(results[rule], universe.map(item => ({ ...item, score: score(item.stock, now, item.changes) }))
                .sort((a, b) => b.score - a.score).slice(0, Math.round(universe.length / 10)));
        }
    }
    for (const [rule, list] of Object.entries(results)) {
        console.log(name, rule, Object.fromEntries(Object.keys(list[0]).map(key => [key, percent(mean(list.map(item => item[key])))])));
    }
}
