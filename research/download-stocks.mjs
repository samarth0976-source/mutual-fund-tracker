/*
 * Ten years of weekly prices for every NSE share listed today. Takes a few minutes:
 *   node research/download-stocks.mjs stocks.ndjson
 */
import fs from 'fs';
import { http, mapLimit } from '../lib/http.js';

const [, , output = 'stocks.ndjson'] = process.argv;
const { data } = await http.post('https://scanner.tradingview.com/india/scan', {
    columns: ['name'],
    filter: [{ left: 'exchange', operation: 'equal', right: 'NSE' }, { left: 'type', operation: 'equal', right: 'stock' }],
    range: [0, 5000]
});

const file = fs.createWriteStream(output);
await mapLimit(data.data.map(row => row.d[0]), 8, async (symbol) => {
    const { data: page } = await http.get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol.replace(/_/g, '&'))}.NS`, {
        params: { range: '10y', interval: '1wk' }
    });
    const { timestamp = [], indicators } = page.chart.result[0];
    const { close, volume } = indicators.quote[0];
    const adjusted = indicators.adjclose[0].adjclose; // Includes dividends
    const weeks = timestamp.map((time, i) => [time, close[i], adjusted[i], volume[i]]).filter(([, price]) => price > 0);
    if (weeks.length) file.write(`${JSON.stringify({ s: symbol, w: weeks })}\n`);
});
file.end();
