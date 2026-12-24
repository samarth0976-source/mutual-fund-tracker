/*
 * Month-end NAVs of every direct growth plan MFAPI knows, including funds that no longer exist.
 * Takes a few minutes:  node research/download-funds.mjs funds.ndjson
 */
import fs from 'fs';
import { http, mapLimit } from '../lib/http.js';

const [, , output = 'funds.ndjson'] = process.argv;
const { data: schemes } = await http.get('https://api.mfapi.in/mf');
const plans = schemes.filter(({ schemeName: name }) => /direct/i.test(name) && /growth|cumulative/i.test(name)
    && !/idcw|dividend|bonus|payout|institutional|segregated|fixed maturity|\bfmp\b|interval|fixed term|capital protection|series/i.test(name));

const file = fs.createWriteStream(output);
await mapLimit(plans, 10, async ({ schemeCode }) => {
    const { data } = await http.get(`https://api.mfapi.in/mf/${schemeCode}`);
    const months = {};
    // Newest first, so the first one seen in a month is its last
    for (const { date, nav } of data.data) {
        const [, month, year] = date.split('-');
        if (Number(nav) > 0) months[`${year}-${month}`] ??= Number(nav);
    }
    if (Object.keys(months).length) {
        file.write(`${JSON.stringify({ code: schemeCode, name: data.meta.scheme_name, cat: data.meta.scheme_category, m: months })}\n`);
    }
});
file.end();
console.log(`Saved ${plans.length} plans to ${output}`);
