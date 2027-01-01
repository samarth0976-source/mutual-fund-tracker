/*
 * Collects what is needed to live through the days in src/data/famous-days.js again:
 *
 *   node research/famous-days.mjs candles.json [vix.json]
 *
 * `candles.json` is the one research/next-candle.py uses. `vix.json` has the same form, for days of which
 * the India VIX is known every 5 minutes. For other days it is worked out from its four values of the day,
 * which Yahoo has, and the index. Writes src/data/famous-candles.json.
 */
import fs from 'fs';
import { cleanCandles, dateOf, isWeekday, learnSizes, minuteOf } from '../lib/candles.js';
import { FAMOUS_DAYS } from '../src/data/famous-days.js';

const YAHOO = 'https://query1.finance.yahoo.com/v8/finance/chart/%5EINDIAVIX';
const USUAL_DAYS = 20;
const DAY = 86400000;
const WEEKLY_SINCE = '2019-02-11'; // Before that, NIFTY options ended once a month
const TUESDAYS_SINCE = '2025-09-01'; // Before that, on Thursdays

const read = (file) => Map.groupBy(cleanCandles(JSON.parse(fs.readFileSync(file))), candle => dateOf(candle[0]));
const round = (value, digits = 2) => Number(value.toFixed(digits));
const addDays = (date, days) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);

const days = read(process.argv[2]);
const dates = [...days.keys()].sort();
const knownVix = process.argv[3] ? read(process.argv[3]) : new Map();
const traded = new Set(dates);
const isTrading = (date) => (date <= dates.at(-1) ? traded.has(date) : isWeekday(date));

const expiriesFrom = (date) => {
    const found = [];
    for (let day = date; found.length < 2; day = addDays(day, 1)) {
        const weekday = new Date(day).getUTCDay();
        if (weekday !== (day >= TUESDAYS_SINCE ? 2 : 4)) continue;
        if (date < WEEKLY_SINCE && addDays(day, 7).slice(0, 7) === day.slice(0, 7)) continue; // Not the last of the month
        let expiry = day;
        while (!isTrading(expiry)) expiry = addDays(expiry, -1);
        if (expiry >= date && !found.includes(expiry)) found.push(expiry);
    }
    return found;
};

const loadVix = async (date) => {
    const from = Date.parse(date) / 1000 - 5 * 3600;
    const response = await fetch(`${YAHOO}?period1=${from}&period2=${from + 86400}&interval=1d`, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    const { timestamp, indicators } = (await response.json()).chart.result[0];
    const i = (timestamp || []).findIndex(time => dateOf(time) === date);
    if (i < 0) throw new Error(`No VIX for ${date}`);
    const { open, high, low, close } = indicators.quote[0];
    return [open[i], high[i], low[i], close[i]];
};

const toMinute = (clock) => clock.split(':').reduce((hours, minutes) => hours * 60 + Number(minutes), 0);

/** While trading is stopped, the source shows prices of orders that wait for the opening. Nobody could trade at them. */
const freeze = (candles, halt) => {
    if (!halt) return candles;
    const [from, to] = halt.map(toMinute);
    const last = candles.findLast(candle => minuteOf(candle[0]) < from)[4];
    return candles.map(candle => (minuteOf(candle[0]) >= from && minuteOf(candle[0]) < to ? [candle[0], last, last, last, last] : candle));
};

/**
 * The VIX goes from its first to its last value, and is high when the index is low. Its first value is
 * still that of the evening before, so after a big fall overnight it starts higher.
 */
export const buildVix = (candles, [open, high, low, close], lastPrice) => {
    const prices = candles.map(candle => candle[4]);
    const [bottom, top] = [Math.min(...prices), Math.max(...prices)];
    const steps = prices.length - 1;
    const fear = prices.map(price => low + ((high - low) * (top - price)) / (top - bottom));
    const start = candles[0][1] / lastPrice < 0.98 ? Math.max(fear[0], (open + high) / 2) : open;
    return fear.map((value, i) => {
        const extra = value - (fear[0] + ((fear[steps] - fear[0]) * i) / steps);
        return round(Math.min(high, Math.max(low, start + ((close - start) * i) / steps + extra * 0.6)));
    });
};

if (process.argv[1].endsWith('famous-days.mjs')) {
    const result = {};
    for (const { date, halt } of FAMOUS_DAYS) {
        const index = dates.indexOf(date);
        const candles = freeze(days.get(date), halt);
        const expiries = expiriesFrom(date);
        const { usual, before } = learnSizes(dates.slice(index - USUAL_DAYS, index).map(item => days.get(item)));
        const real = knownVix.get(date);
        const vixAt = real && new Map(real.map(candle => [candle[0], candle[4]]));
        let last = null;
        result[date] = {
            date, candles: candles.map(candle => candle.map(value => round(value))), previous: days.get(dates[index - 1]).map(candle => candle.map(value => round(value))),
            vix: real ? candles.map(([time]) => (last = vixAt.get(time) ?? last)) : buildVix(candles, await loadVix(date), days.get(dates[index - 1]).at(-1)[4]),
            sizes: { usual: Object.fromEntries(Object.entries(usual).map(([minute, size]) => [minute, round(size, 5)])), before: round(before, 5) },
            expiries, calendar: Array.from({ length: (Date.parse(expiries[1]) - Date.parse(date)) / DAY + 1 }, (_, i) => addDays(date, i)).filter(isTrading)
        };
        console.log(date, candles.length, 'candles, options end', expiries.join(' and '), 'VIX', result[date].vix[0], 'to', result[date].vix.at(-1), real ? '(real)' : '');
    }
    fs.writeFileSync(new URL('../src/data/famous-candles.json', import.meta.url), JSON.stringify({
        source: 'NIFTY 50 candles from github.com/technovusin/nifty50-historical-data, joined to 5 minutes. MIT License, Copyright (c) 2026 Technovus Solutions. Permission is granted, free of charge, to use, copy, modify, merge, publish, distribute, sublicense and sell copies, provided that this notice is included. The data is provided "as is", without warranty of any kind.',
        days: result
    }));
}
