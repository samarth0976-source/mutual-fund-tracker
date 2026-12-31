import { CANDLES_A_DAY, dateOf, openingOf, STEP } from './candles.js';
import { http, mapLimit } from './http.js';
import { expiryAfter, STRIKE_STEP } from './options.js';

const HISTORY_URL = 'https://groww.in/v1/api/stocks_fo_data/v1/charting_service/chart/exchange/NSE/segment/FNO';
const SIDE = 30; // Strikes kept on each side of the first price of the day
const STRIKES = SIDE * 2 + 1;
const TICK = 0.05;
const IN_TIME = 75; // Seconds after a candle has closed in which prices still belong to that moment
const DAYS_BACK = 10; // Trading days in which gaps are filled
const ENOUGH = CANDLES_A_DAY - 5;
const KINDS = ['CE', 'PE'];

/** Prices as 2 bytes each, in steps of 5 paise: all calls from the lowest strike up, then all puts. 0 is no price. */
export const pack = (prices) => Buffer.from(Uint16Array.from(prices, price => (price ? Math.min(65535, Math.round(price / TICK)) : 0)).buffer);
export const unpack = (stored) => {
    const bytes = stored.buffer instanceof ArrayBuffer ? stored : stored.buffer; // MongoDB wraps it
    return Array.from({ length: bytes.length / 2 }, (_, i) => Math.round((bytes[i * 2] + bytes[i * 2 + 1] * 256) * TICK * 100) / 100);
};

const nextDate = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
/** The two expiries that can be traded on a past day */
export const expiriesOf = (date, isTrading) => {
    const first = expiryAfter(date, isTrading);
    return [first, expiryAfter(nextDate(first, 2), isTrading)];
};
const lowestStrike = (spot) => (Math.round(spot / STRIKE_STEP) - SIDE) * STRIKE_STEP;

/**
 * Keeps the real prices of options, as they can't be found any more once an option has ended. During
 * trading they are saved whenever a candle closes. Later, gaps are filled from the history of options
 * that haven't ended. `getContracts(expiry)` returns { spot, time, contracts: [{ id, kind, strike, price }] }.
 */
export const createOptionDays = ({ OptionDay, isReady, clock, getContracts, getExpiries }) => {
    const isOn = () => Boolean(OptionDay) && isReady();
    const saved = new Set(); // Moments that are done
    const volumes = new Map(); // At the last moment, by contract
    let filledFor = null;

    const store = (date, expiry, first, slots) => OptionDay.updateOne({ _id: `${date}:${expiry}` }, {
        $setOnInsert: { date, expiry, first }, $set: Object.fromEntries(Object.entries(slots).map(([slot, value]) => [`slots.${slot}`, value]))
    }, { upsert: true });

    /** Saves the prices of now, if a candle has just closed */
    const saveNow = async ({ vix }) => {
        if (!isOn()) return;
        const now = clock();
        const date = dateOf(now);
        const slot = Math.floor((now - openingOf(date)) / STEP);
        const late = now - openingOf(date) - slot * STEP;
        const moment = `${date}:${slot}`;
        if (slot < 1 || slot > CANDLES_A_DAY || late > IN_TIME || !vix || saved.has(moment)) return;
        saved.add(moment);
        try {
            for (const expiry of (await getExpiries()).filter(item => item >= date).slice(0, 2)) {
                const { spot, contracts } = await getContracts(expiry);
                const id = `${date}:${expiry}`;
                const first = (await OptionDay.findById(id, 'first').lean())?.first ?? lowestStrike(spot);
                const prices = new Array(STRIKES * 2).fill(0);
                for (const { id: contract, kind, strike, price, volume } of contracts) {
                    const isOld = volumes.get(contract) === volume; // It hasn't traded since
                    volumes.set(contract, volume);
                    if (isOld) continue;
                    const place = (strike - first) / STRIKE_STEP;
                    if (Number.isInteger(place) && place >= 0 && place < STRIKES) prices[place + KINDS.indexOf(kind) * STRIKES] = price;
                }
                await store(date, expiry, first, { [slot]: { spot, vix, time: Math.round(clock()), prices: pack(prices) } });
            }
        } catch (error) {
            saved.delete(moment); // There may be time for another try
            throw error;
        }
    };

    /** Reads the closing price of each candle, for all days since `from` */
    const loadHistory = async (id, from) => {
        const { data } = await http.get(`${HISTORY_URL}/${id}`, { params: { startTimeInMillis: from * 1000, endTimeInMillis: Math.round(clock()) * 1000, intervalInMinutes: 5 } });
        return new Map((data.candles || []).map(([time, open, , , close]) => [time, { open, close }]));
    };

    /**
     * Fills what is missing for recent days, for options that still trade. `days` are the past days of
     * the index, as in lib/nifty.js. Does it once for each newest day.
     */
    const fillGaps = async (days, isTrading) => {
        const newest = [...days.keys()].at(-1);
        if (!isOn() || !newest || filledFor === newest) return 0;
        filledFor = newest;
        try {
            const dates = [...days.keys()].slice(-DAYS_BACK);
            const existing = new Map((await OptionDay.find({ date: { $gte: dates[0] } }).lean()).map(day => [day._id, day]));
            const missing = Map.groupBy(dates.flatMap(date => expiriesOf(date, isTrading).map(expiry => ({ date, expiry })))
                .filter(({ date, expiry }) => Object.keys(existing.get(`${date}:${expiry}`)?.slots || {}).length < Math.min(ENOUGH, days.get(date).candles.length - 5)), item => item.expiry);
            const trading = await getExpiries();
            let filled = 0;
            for (const [expiry, items] of missing) {
                if (!trading.includes(expiry)) continue;
                const starts = new Map(items.map(({ date }) => [date, existing.get(`${date}:${expiry}`)?.first ?? lowestStrike(days.get(date).candles[0][1])]));
                const wanted = new Set([...starts.values()].flatMap(first => Array.from({ length: STRIKES }, (_, i) => first + i * STRIKE_STEP)));
                const contracts = (await getContracts(expiry)).contracts.filter(({ strike }) => wanted.has(strike));
                const history = new Map(await mapLimit(contracts, 2, async ({ id, kind, strike }) => [kind + strike, await loadHistory(id, openingOf(items[0].date)).catch(() => new Map())]));
                for (const { date } of items) {
                    const { candles, vix } = days.get(date);
                    const first = starts.get(date);
                    const known = existing.get(`${date}:${expiry}`)?.slots || {};
                    const slots = {};
                    candles.forEach(([time, open, , , close], i) => {
                        const all = (name) => KINDS.flatMap(kind => Array.from({ length: STRIKES }, (_, n) => history.get(kind + (first + n * STRIKE_STEP))?.get(time)?.[name] || 0));
                        const prices = all('close'); // 0 when it didn't trade in this candle
                        if (!prices.some(Boolean)) return;
                        if (i === 0 && !known[0]) slots[0] = { spot: open, vix: vix[0], time, prices: pack(all('open')) };
                        if (!known[i + 1]) slots[i + 1] = { spot: close, vix: vix[i], time: time + STEP, prices: pack(prices) };
                    });
                    if (!Object.keys(slots).length) continue;
                    await store(date, expiry, first, slots);
                    filled++;
                }
            }
            return filled;
        } catch (error) {
            filledFor = null;
            throw error;
        }
    };

    /** The real prices of a day: [{ expiry, first, slots: [null or { spot, vix, time, CE: [prices], PE }] }] */
    const read = async (date) => {
        if (!isOn()) return [];
        const found = await OptionDay.find({ date }).lean();
        return found.map(({ expiry, first, slots }) => ({
            expiry, first, slots: Array.from({ length: CANDLES_A_DAY + 1 }, (_, i) => {
                if (!slots?.[i]) return null;
                const { spot, vix, time, prices } = slots[i];
                const all = unpack(prices);
                return { spot, vix, time, CE: all.slice(0, STRIKES), PE: all.slice(STRIKES) };
            })
        })).filter(({ slots }) => slots.filter(Boolean).length >= ENOUGH / 2);
    };

    /** Past days on which the options that end first have real prices for nearly the whole day */
    const listDates = async (isTrading) => {
        if (!isOn()) return [];
        const found = await OptionDay.aggregate([{ $project: { date: 1, expiry: 1, count: { $size: { $objectToArray: { $ifNull: ['$slots', {}] } } } } }, { $match: { count: { $gte: ENOUGH } } }, { $sort: { date: 1 } }]);
        return found.filter(({ date, expiry }) => expiriesOf(date, isTrading)[0] === expiry).map(({ date }) => date);
    };

    return { saveNow, fillGaps, read, listDates };
};
