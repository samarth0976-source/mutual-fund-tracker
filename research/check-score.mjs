/*
 * Checks that lib/score.js gives the same answers as train-shares.py, for the last week in the data:
 *   python research/train-shares.py data lib/models/shares.json last-week.json
 *   node research/check-score.mjs data last-week.json
 */
import fs from 'fs';
import path from 'path';
import { measureWeeks, predict, rankAll, scoreShares } from '../lib/score.js';

const [, , folder, answers] = process.argv;
const lines = (name) => fs.readFileSync(path.join(folder, name), 'utf8').trim().split('\n').map(line => JSON.parse(line));
const expected = new Map(JSON.parse(fs.readFileSync(answers)).map(share => [share.share, share]));
const results = new Map(lines('results.ndjson').map(row => [row.name, row]));
const { week } = expected.values().next().value;

const shares = scoreShares(lines('prices.ndjson').filter(row => results.has(row.s)).map(({ s, w }) =>
    ({ symbol: s, sector: results.get(s).sector, weeks: measureWeeks(w, week), results: results.get(s) })));
console.log(`${shares.length} shares here, ${expected.size} there, ${shares.filter(share => expected.has(share.symbol)).length} the same`);

const worst = {};
for (const { symbol, facts, strength, value, ratings } of shares) {
    const other = expected.get(symbol);
    if (!other) continue;
    const all = { ...facts, strength, value };
    for (const [name, mine] of Object.entries(all)) {
        if (!(name in other) || name === 'traded') continue;
        const [a, b] = [mine ?? null, other[name] ?? null];
        const difference = a === null || b === null ? (a === b ? 0 : Infinity) : Math.abs(a - b) / Math.max(1e-3, Math.abs(b));
        if (difference > (worst[name]?.[0] ?? 0.001)) worst[name] = [difference, symbol, a, b];
    }
    if (!ratings.year) throw new Error('No rating');
}
console.log('Facts that differ by over 0.1%:', worst);
console.log('Small differences are expected where training had to estimate: the number of shares, and results that came out very recently.');

// The model alone, given exactly the same facts
const model = JSON.parse(fs.readFileSync(new URL('../lib/models/shares.json', import.meta.url)));
const list = [...expected.values()];
const facts = Object.keys(list[0]).filter(name => list.some(share => typeof share[name] === 'number'));
const places = Object.fromEntries(facts.map(name => [name, rankAll(list.map(share => share[name]))]));
for (const [horizon, { trees }] of Object.entries(model.horizons)) {
    const furthest = Math.max(...list.map((share, i) => Math.abs(predict(trees, Object.fromEntries(facts.map(name => [name, places[name][i]]))) - share[`model_${horizon}`])));
    console.log(`Model for "${horizon}": largest difference ${furthest.toExponential(1)}`);
}
