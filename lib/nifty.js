import fs from 'fs';
import { checkForecast, cleanCandles, CLOSES, dateOf, forecastNext, isWeekday, learnSizes, minuteOf, openingOf, OPENS, settlementOf, STEP } from './candles.js';
import { http, mapLimit } from './http.js';
import { createOptionDays, expiriesOf } from './option-days.js';
import { daysLeft, marketForward, riskOf } from './options.js';

const MODEL = JSON.parse(fs.readFileSync(new URL('./models/candles.json', import.meta.url)));

const CHART_URL = 'https://groww.in/v1/api/charting_service/v2/chart/exchange/NSE/segment/CASH';
const INDEX_URL = 'https://groww.in/v1/api/stocks_data/v1/tr_live_indices/exchange/NSE/segment/CASH';
const CHAIN_URL = 'https://groww.in/v1/api/option_chain_service/v1/option_chain/derivatives/nifty';
const OPTION_URL = 'https://groww.in/v1/api/stocks_fo_data/v1/tr_live_prices/exchange/NSE/segment/FNO';

const DAY = 24 * 60 * 60;
const FULL_DAY = 60; // Candles. Shorter days are holidays with a special session.
const PART = 30; // Days in one request
const KEPT_PARTS = 13;
const USUAL_DAYS = 20;
const NEW_FOR = 3 * 60 * 60 * 1000;
const SHOWN_STRIKES = 15; // On each side
const IN_TIME = 90; // Seconds after a candle starts in which a forecast of it still counts
const STALE = 10 * 60; // Seconds without a new price

const round = (value) => (typeof value === 'number' ? Math.round(value * 100) / 100 : null);
const nowSeconds = () => Date.now() / 1000;

/** Whether the market is open by the clock. Holidays show by having no candles. */
const isTradingTime = (time) => isWeekday(dateOf(time)) && minuteOf(time) >= OPENS && minuteOf(time) < CLOSES;

/**
 * NIFTY 50 candles of 5 minutes, live and for past days, with a forecast of the next one, and its
 * options. `Snapshot`, `NiftyForecast` and `OptionDay` are null without a database.
 */
export const createNifty = ({ cache, Snapshot = null, NiftyForecast = null, OptionDay = null, isReady = () => true, clock = nowSeconds }) => {
    // Dates mapped to { candles: [[seconds, open, high, low, close]], vix: [value at each candle] }
    let history = null;
    let updatedAt = 0;
    let updating = null;

    const loadCandles = async (symbol, end, days) => {
        const { data } = await http.get(`${CHART_URL}/${symbol}`, {
            params: { startTimeInMillis: Math.round((end - days * DAY) * 1000), endTimeInMillis: Math.round(end * 1000), intervalInMinutes: 5 }
        });
        return (data.candles || []).map(([time, open, high, low, close]) => [time, open, high, low, close]);
    };

    /** Adds the last `parts` months to what is there already */
    const update = async (parts) => {
        const end = clock();
        const loaded = await mapLimit(['NIFTY', 'INDIAVIX'].flatMap(symbol => Array.from({ length: parts }, (_, i) => [symbol, end - i * PART * DAY])), 4,
            async ([symbol, until]) => [symbol, await loadCandles(symbol, until, PART)]);
        const of = (name) => loaded.filter(([symbol]) => symbol === name).flatMap(([, candles]) => candles).sort((a, b) => a[0] - b[0]);
        const vix = new Map(of('INDIAVIX').map(candle => [candle[0], candle[4]]));
        const today = dateOf(end);
        const isOver = minuteOf(end) > CLOSES + 10;
        for (const [date, candles] of Map.groupBy(cleanCandles(of('NIFTY')), candle => dateOf(candle[0]))) {
            const unique = [...new Map(candles.map(candle => [candle[0], candle])).values()];
            if (unique.length < FULL_DAY || (date === today && !isOver)) continue;
            let last = null;
            history.set(date, { candles: unique, vix: unique.map(([time]) => (last = vix.get(time) ?? last)) });
        }
        history = new Map([...history].filter(([, day]) => day.vix.some(Boolean)).sort(([a], [b]) => a.localeCompare(b)));
        updatedAt = Date.now();
        if (Snapshot && isReady()) {
            await Snapshot.findByIdAndUpdate('nifty-candles', { data: { days: [...history] }, savedAt: new Date() }, { upsert: true })
                .catch(error => console.warn('Could not save NIFTY candles:', error.message));
        }
    };

    /** Whether a day has ended since the last look */
    const isBehind = () => {
        const now = clock();
        const over = openingOf(dateOf(now)) + (CLOSES - OPENS + 11) * 60;
        return isWeekday(dateOf(now)) && now >= over && Date.now() / 1000 - updatedAt / 1000 > now - over;
    };

    /** All past days. Older ones than the source still has stay in the database, so this grows with time. */
    const getHistory = async () => {
        if (history && Date.now() - updatedAt < NEW_FOR && !isBehind()) return history;
        updating ??= (async () => {
            if (!history) {
                const saved = Snapshot && isReady() ? await Snapshot.findById('nifty-candles').lean().catch(() => null) : null;
                history = new Map(saved?.data?.days || []);
            }
            const newest = [...history.keys()].at(-1);
            const isRecent = newest && clock() - openingOf(newest) < (PART - 5) * DAY;
            await update(isRecent ? 1 : KEPT_PARTS);
        })().finally(() => { updating = null; });
        try {
            await updating;
        } catch (error) {
            if (!history?.size) {
                history = null;
                throw error;
            }
            console.warn('Could not refresh NIFTY candles:', error.message);
            updatedAt = Date.now() - NEW_FOR + 60 * 1000;
        }
        return history;
    };

    /** A calendar that knows the holidays of the past */
    const calendarOf = (days) => {
        const newest = [...days.keys()].at(-1);
        const today = dateOf(clock());
        // A weekday that passed without candles was a holiday
        return (date) => (date <= newest || date < today ? days.has(date) : isWeekday(date));
    };

    const sizesBefore = (days, date) => learnSizes([...days].filter(([day]) => day < date).slice(-USUAL_DAYS).map(([, { candles }]) => candles));

    /** The days that can be practised on: those with enough days before them */
    const getDays = async () => {
        const days = await getHistory();
        const dates = [...days.keys()].slice(USUAL_DAYS);
        const real = new Set(await optionDays.listDates(calendarOf(days)).catch(() => []));
        return { dates, real: dates.filter(date => real.has(date)) };
    };

    /** Everything needed to live through a past day again. Null for a day that isn't there. */
    const getDay = async (date) => {
        const days = await getHistory();
        const dates = [...days.keys()];
        const index = dates.indexOf(date);
        if (index < USUAL_DAYS) return null;
        const isTrading = calendarOf(days);
        const expiries = expiriesOf(date, isTrading);
        const last = expiries.at(-1);
        return {
            date, ...days.get(date), previous: days.get(dates[index - 1]).candles, sizes: sizesBefore(days, date), expiries,
            options: await optionDays.read(date).catch(() => []), // Real prices, where there are any
            // Trading days from this one to the last expiry, so the browser can count the time left
            calendar: Array.from({ length: Math.round((Date.parse(last) - Date.parse(date)) / (DAY * 1000)) + 1 }, (_, i) => new Date(Date.parse(date) + i * DAY * 1000).toISOString().slice(0, 10)).filter(isTrading)
        };
    };

    // ===== Now =====

    const loadIndex = async (symbol) => {
        const { data } = await http.get(`${INDEX_URL}/${symbol}/latest`);
        // Called milliseconds, but these are seconds
        return { price: data.value, previousClose: data.close, time: data.tsInMillis };
    };

    /** Saves a forecast before its candle is far, so that nobody can say it was made up afterwards */
    const saveForecast = async (forecast) => {
        if (!NiftyForecast || !isReady() || !forecast) return;
        const madeAt = clock();
        if (madeAt < forecast.time - 5 || madeAt > forecast.time + IN_TIME) return;
        await NiftyForecast.updateOne({ time: forecast.time }, { $setOnInsert: {
            date: dateOf(forecast.time), madeAt: new Date(madeAt * 1000), from: forecast.from, size: forecast.size, closeLow: forecast.closeLow, closeHigh: forecast.closeHigh, chance: forecast.chance
        } }, { upsert: true }).catch(error => { if (error.code !== 11000) console.warn('Could not save a forecast:', error.message); });
    };

    /** The last session, or the current one: its candles, the price now and the forecast of the next candle */
    const getLive = async () => {
        const days = await getHistory();
        const { value } = await cache.get('nifty-now', isTradingTime(clock()) ? 4000 : 60 * 1000, async () => {
            const now = clock();
            const [index, vix, loaded] = await Promise.all([loadIndex('NIFTY'), loadIndex('INDIAVIX').catch(() => null), loadCandles('NIFTY', now + 60, 1)]);
            const today = cleanCandles(loaded).filter(candle => dateOf(candle[0]) === dateOf(now));
            const isOpen = isTradingTime(now) && today.length > 0 && now - index.time < STALE;
            let candles = today;
            if (!candles.length) candles = [...days.values()].at(-1).candles;
            else if (isOpen) {
                // The chart can be some seconds behind the price
                const start = Math.floor(now / STEP) * STEP;
                const last = candles.at(-1);
                if (last[0] === start) candles = [...candles.slice(0, -1), [start, last[1], Math.max(last[2], index.price), Math.min(last[3], index.price), index.price]];
                else if (last[0] === start - STEP) candles = [...candles, [start, index.price, index.price, index.price, index.price]];
            }
            const date = dateOf(candles[0][0]);
            const closed = isOpen ? candles.filter(([time]) => time + STEP <= now) : candles;
            const sizes = sizesBefore(days, date);
            const forecast = isOpen && closed.length ? forecastNext(closed, sizes, MODEL) : null;
            if (forecast) await saveForecast(forecast);
            return { date, isOpen, price: index.price, previousClose: index.previousClose, vix: vix?.price ?? null, candles, forecast, sizes, readAt: now };
        });
        return { ...value, now: clock() };
    };

    const findExpiries = async () => (await loadChain()).expiries;

    /** The options of one expiry, as { expiries, expiry, lot, spot, time, contracts: { id: {...} } } */
    const loadChain = async (expiry = null) => (await cache.get(`nifty-chain:${expiry || ''}`, isTradingTime(clock() - 120) ? 8000 : 5 * 60 * 1000, async () => {
        const { data } = await http.get(CHAIN_URL, { params: expiry ? { expiry } : {} });
        const { optionChains, expiryDetailsDto } = data.optionChain;
        const contracts = [];
        for (const { strikePrice, callOption, putOption } of optionChains) {
            for (const [kind, option] of [['CE', callOption], ['PE', putOption]]) {
                if (!option?.growwContractId) continue;
                contracts.push({
                    id: option.growwContractId, kind, strike: strikePrice / 100, price: option.ltp || null, change: round(option.dayChangePerc),
                    volume: option.volume || 0, interest: option.openInterest || 0
                });
            }
        }
        return { expiries: expiryDetailsDto.expiryDates, expiry: expiry || expiryDetailsDto.currentExpiry, lot: expiryDetailsDto.expiryLotSize, spot: data.livePrice.value, time: data.livePrice.tsInMillis, contracts };
    })).value;

    const optionDays = createOptionDays({ OptionDay, isReady, clock, getContracts: loadChain, getExpiries: findExpiries });

    /** The options around the price now, with their risks. Null for an expiry that doesn't exist. */
    const getChain = async (wanted) => {
        const expiries = await findExpiries();
        // Without a date the source leaves out some prices, so always ask for one
        const today = dateOf(clock());
        const expiry = wanted || expiries.find(date => date > today || (date === today && minuteOf(clock()) < CLOSES)) || expiries[0];
        if (!expiries.includes(expiry)) return null;
        const { lot, spot, time, contracts } = await loadChain(expiry);
        const isTrading = calendarOf(await getHistory());
        const strikes = [...new Set(contracts.map(contract => contract.strike))].sort((a, b) => a - b);
        const middle = strikes.reduce((best, strike, i) => (Math.abs(strike - spot) < Math.abs(strikes[best] - spot) ? i : best), 0);
        const shown = new Set(strikes.slice(Math.max(0, middle - SHOWN_STRIKES), middle + SHOWN_STRIKES + 1));
        const rows = Map.groupBy(contracts.filter(contract => shown.has(contract.strike)), contract => contract.strike);
        const priceOf = (pair, kind) => pair.find(contract => contract.kind === kind)?.price;
        const forward = marketForward([...rows].map(([strike, pair]) => [strike, priceOf(pair, 'CE'), priceOf(pair, 'PE')]), spot) ?? undefined;
        return {
            expiries, expiry, lot, spot, time, days: round(daysLeft(time, expiry, isTrading)),
            strikes: [...rows].sort((a, b) => a[0] - b[0]).map(([strike, pair]) => ({
                strike, ...Object.fromEntries(pair.map(({ id, kind, price, change, volume, interest }) => {
                    const risk = price ? riskOf({ kind, strike, price, spot, time, expiry, isTrading, forward }) : null;
                    return [kind, { id, price, change, volume, interest, volatility: risk && round(risk.volatility * 100), delta: risk && round(risk.delta), theta: risk && round(risk.theta) }];
                }))
            }))
        };
    };

    /** One contract by its id. Null if it doesn't exist. */
    const findContract = async (id, expiry) => {
        if (typeof id !== 'string' || !/^NIFTY[A-Z0-9]{8,20}(CE|PE)$/.test(id) || !(await findExpiries()).includes(expiry)) return null;
        const { contracts, lot } = await loadChain(expiry);
        const contract = contracts.find(item => item.id === id);
        return contract ? { id, kind: contract.kind, strike: contract.strike, expiry, lot } : null;
    };

    /** The last price of a contract, at most some seconds old. Null if it never traded. */
    const getOptionPrice = async (id) => {
        const { value } = await cache.get(`nifty-option:${id}`, isTradingTime(clock()) ? 3000 : 5 * 60 * 1000, async () => {
            const { data } = await http.get(`${OPTION_URL}/${id}/latest`);
            return { price: data.ltp || null, time: data.lastTradeTime || 0 };
        });
        return value;
    };

    /** The level that decides what options are worth when they end. Null while it isn't known. */
    const getSettlement = async (date) => {
        const day = (await getHistory()).get(date);
        return day ? settlementOf(day.candles) : null;
    };

    /** How the forecasts that were saved in advance turned out */
    const getRecord = async () => {
        if (!NiftyForecast || !isReady()) return { days: [], total: null };
        const [saved, days] = await Promise.all([NiftyForecast.find().sort({ time: 1 }).lean(), getHistory()]);
        const live = await getLive().catch(() => null);
        const closed = new Map([...days.values()].flatMap(day => day.candles).map(candle => [candle[0], candle]));
        for (const candle of live?.candles || []) if (candle[0] + STEP <= clock()) closed.set(candle[0], candle);
        const results = saved.filter(forecast => closed.has(forecast.time)).map(forecast => ({ date: forecast.date, ...checkForecast(forecast, closed.get(forecast.time)) }));
        const sum = (items) => {
            const guesses = items.filter(item => item.isRight !== null);
            return { forecasts: items.length, inRange: items.filter(item => item.inRange).length, guesses: guesses.length, right: guesses.filter(item => item.isRight).length };
        };
        return { total: results.length ? sum(results) : null, days: [...Map.groupBy(results, item => item.date)].map(([date, items]) => ({ date, ...sum(items) })).reverse().slice(0, 30) };
    };

    /** Keeps forecasting during trading while the server is awake */
    const watch = async () => {
        const now = clock();
        if (!isReady() || !isTradingTime(now - 60)) return; // The last prices of the day come just after it
        const { isOpen, vix, date } = await getLive();
        if (isOpen || (date === dateOf(now) && !isTradingTime(now))) await optionDays.saveNow({ vix });
    };

    /** Completes the option prices of recent days, outside trading hours */
    const fillGaps = async () => {
        if (!isReady() || isTradingTime(clock())) return 0;
        const days = await getHistory();
        return optionDays.fillGaps(days, calendarOf(days));
    };

    /** Whether the server should stay awake: from before trading until its prices are saved, but not on holidays */
    const isNeeded = async () => {
        const now = clock();
        const minute = minuteOf(now);
        if (!isWeekday(dateOf(now)) || minute < OPENS - 105 || minute > CLOSES + 45) return false;
        if (minute < OPENS + 15) return true;
        return (await getLive()).date === dateOf(now);
    };

    return { getDays, getDay, getLive, getChain, findContract, getOptionPrice, getSettlement, getRecord, watch, fillGaps, isNeeded, isOpen: () => isTradingTime(clock()) };
};
