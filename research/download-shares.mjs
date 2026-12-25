/*
 * What train-shares.py learns from: ten years of weekly prices for every NSE share listed today, and
 * its quarterly and yearly results. Takes a few minutes:
 *   node research/download-shares.mjs data
 */
import fs from 'fs';
import path from 'path';
import { http, mapLimit } from '../lib/http.js';
import { RESULT_COLUMNS, spellingsOf } from '../lib/market.js';

const [, , folder = 'data'] = process.argv;
fs.mkdirSync(folder, { recursive: true });

const columns = ['name', ...RESULT_COLUMNS];
const shares = [];
for (let from = 0; ; from += 300) {
    const { data } = await http.post('https://scanner.tradingview.com/india/scan', {
        columns,
        filter: [{ left: 'exchange', operation: 'equal', right: 'NSE' }, { left: 'type', operation: 'equal', right: 'stock' }, { left: 'is_primary', operation: 'equal', right: true }],
        sort: { sortBy: 'market_cap_basic', sortOrder: 'desc' }, range: [from, from + 300]
    });
    shares.push(...data.data.map(row => Object.fromEntries(columns.map((column, i) => [column, row.d[i]]))));
    if (data.data.length < 300) break;
}
fs.writeFileSync(path.join(folder, 'results.ndjson'), shares.map(share => JSON.stringify(share)).join('\n'));

const load = async (symbol) => {
    const { data } = await http.get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`, { params: { range: '10y', interval: '1wk' } });
    const { timestamp = [], indicators } = data.chart.result[0];
    const { close, volume } = indicators.quote[0];
    const adjusted = indicators.adjclose[0].adjclose; // Includes dividends
    return timestamp.map((time, i) => [time, close[i], adjusted[i], volume[i]]).filter(([, price]) => price > 0);
};
fs.writeFileSync(path.join(folder, 'nifty.json'), JSON.stringify(await load('^NSEI')));

const file = fs.createWriteStream(path.join(folder, 'prices.ndjson'));
let missing = 0;
await mapLimit(shares, 8, async ({ name }) => {
    for (const spelling of spellingsOf(name)) {
        const weeks = await load(`${spelling}.NS`).catch(() => []);
        if (weeks.length) return file.write(`${JSON.stringify({ s: name, w: weeks })}\n`);
    }
    missing++;
});
file.end();
console.log(`${shares.length} shares, ${missing} without prices`);
