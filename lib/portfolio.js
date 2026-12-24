import { companyKey } from './market.js';

const DAY = 24 * 60 * 60;
const YEAR = 365 * DAY;
const CHART_POINTS = 150;

export const toSeconds = (date) => Date.parse(`${date}T00:00:00Z`) / 1000;

const round = (value, digits = 2) => Number(value.toFixed(digits));

/** The last point at or before `time`, from points sorted by time. */
const pointAt = (points, time) => {
    let [low, high] = [0, points.length];
    while (low < high) {
        const middle = (low + high) >> 1;
        if (points[middle].time <= time) low = middle + 1;
        else high = middle;
    }
    return points[low - 1] || null;
};

/** The first point on or after `time`. A purchase on a holiday gets the next working day's price. */
export const pointFrom = (points, time) => {
    const before = pointAt(points, time - 1);
    return (before ? points[points.indexOf(before) + 1] : points[0]) || null;
};

/**
 * Yearly return in percent for money paid in (negative) and taken out (positive) on different days.
 * Null when there is no answer, or when it would come from less than a month of data.
 */
export const xirr = (flows) => {
    if (!flows.some(f => f.amount > 0) || !flows.some(f => f.amount < 0)) return null;
    const start = Math.min(...flows.map(f => f.time));
    if (Math.max(...flows.map(f => f.time)) - start < 30 * DAY) return null;
    const total = (rate) => flows.reduce((sum, f) => sum + f.amount / (1 + rate) ** ((f.time - start) / YEAR), 0);

    let [low, high] = [-0.9999, 100];
    if (total(low) * total(high) > 0) return null;
    for (let i = 0; i < 200; i++) {
        const middle = (low + high) / 2;
        if (total(low) * total(middle) <= 0) high = middle;
        else low = middle;
    }
    return round(((low + high) / 2) * 100);
};

/** The monthly dates of a SIP, from its first date up to `until`. The 31st becomes the last day of shorter months. */
export const sipDates = (start, until) => {
    const first = new Date(start * 1000);
    const dates = [];
    for (let month = 0; ; month++) {
        const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + month + 1, 0)).getUTCDate();
        const time = Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + month, Math.min(first.getUTCDate(), lastDay)) / 1000;
        if (time > until) return dates;
        dates.push(time);
    }
};

/** Turns saved entries for one investment into dated trades. A SIP becomes one purchase a month. */
export const toTrades = (entries, prices, splits = []) => {
    const today = prices.at(-1)?.time ?? Date.now() / 1000;
    const trades = entries.flatMap(entry => {
        if (entry.kind === 'sip') {
            const until = Math.min(entry.endDate ? toSeconds(entry.endDate) : Infinity, today);
            return sipDates(toSeconds(entry.date), until).flatMap(time => {
                const point = pointFrom(prices, time);
                return point ? [{ time: point.time, units: entry.amount / point.value, amount: entry.amount }] : [];
            });
        }
        const time = toSeconds(entry.date);
        if (entry.kind === 'payout') return [{ time, units: 0, amount: -entry.amount }];
        // Prices are adjusted for splits, so older share counts have to be as well
        const ratio = splits.filter(split => split.time > time + DAY).reduce((product, split) => product * split.ratio, 1);
        const sign = entry.kind === 'sell' ? -1 : 1;
        return [{ time, units: sign * entry.units * ratio, amount: sign * entry.units * entry.price }];
    });
    // On the same day, buy before selling
    return trades.sort((a, b) => a.time - b.time || b.units - a.units);
};

const NOTHING = { units: 0, invested: 0, realised: 0, oversold: false };

/** The position after one more trade */
const applyTrade = ({ units, invested, realised, oversold }, trade) => {
    if (trade.units === 0) return { units, invested, realised: realised - trade.amount, oversold }; // A dividend
    if (trade.units > 0) return { units: units + trade.units, invested: invested + trade.amount, realised, oversold };

    const sold = Math.min(-trade.units, units);
    const cost = units ? invested * (sold / units) : 0;
    const left = units - sold;
    return {
        units: left < 1e-6 ? 0 : left,
        invested: left < 1e-6 ? 0 : invested - cost,
        realised: realised - trade.amount - cost,
        oversold: oversold || -trade.units > units * (1 + 1e-6) + 1e-3
    };
};

/** Units, average cost and profit from trades. `oversold` means more was sold than was held at the time. */
export const summarize = (trades) => trades.reduce(applyTrade, NOTHING);

const UNIT_TOLERANCE = 0.01;

/**
 * Combines a fund's rows from a statement with those saved from earlier ones, so statements can
 * be imported again, or one year at a time in any order. Returns everything to keep for the fund.
 *
 * Each statement also says how many units were held when it started. Where the rows don't explain
 * that, an entry marked `opening` fills the gap, at the price in `openingPrice`. It shrinks once the
 * missing statement arrives. It is kept even with 0 units, because an older statement can come later.
 */
export const mergeStatement = ({ opening, openingPrice, entries }, saved, { from, to }) => {
    const others = saved.filter(entry => entry.date < from || entry.date > to);
    const merged = [...others.filter(entry => !entry.opening), ...entries];
    const checkpoints = [
        ...others.filter(entry => entry.opening).map(({ date, balance, price }) => ({ date, balance, price })),
        { date: from, balance: opening, price: openingPrice }
    ].sort((a, b) => a.date.localeCompare(b.date));

    for (const { date, balance, price } of checkpoints) {
        const held = merged.filter(entry => entry.date < date)
            .reduce((sum, { kind, units = 0 }) => sum + (kind === 'sell' ? -units : kind === 'buy' ? units : 0), 0);
        const gap = Math.abs(balance - held) < UNIT_TOLERANCE ? 0 : balance - held;
        merged.push({ kind: gap < 0 ? 'sell' : 'buy', date, units: Math.abs(gap), price, opening: true, balance });
    }
    return merged;
};

/** Value of all investments over time, the money put in, and the same money in the NIFTY 50. */
const buildHistory = (positions, benchmark, now) => {
    const start = Math.min(...positions.map(p => p.trades[0].time));
    const step = Math.max(DAY, (now - start) / CHART_POINTS);
    const times = [];
    for (let time = start; time < now; time += step) times.push(time);
    times.push(now);

    const states = positions.map(({ trades, prices }) => ({ trades, prices, next: 0, held: NOTHING, lastPrice: 0 }));
    let [indexUnits, comparable] = [0, true];

    return times.map(time => {
        const endOfDay = time + DAY - 1; // Market prices are stamped with the time trading opened
        let [value, invested] = [0, 0];
        for (const state of states) {
            for (; state.trades[state.next]?.time <= time; state.next++) {
                const trade = state.trades[state.next];
                state.held = applyTrade(state.held, trade);
                if (trade.units && trade.amount) state.lastPrice = trade.amount / trade.units;
                const level = pointAt(benchmark, trade.time + DAY - 1);
                if (level) indexUnits += trade.amount / level.value;
                else comparable = false;
            }
            // Before the price history starts, the last trade is the best price there is
            value += state.held.units * (pointAt(state.prices, endOfDay)?.value ?? state.lastPrice);
            invested += state.held.invested;
        }
        const level = pointAt(benchmark, endOfDay);
        return [Math.round(time), round(value), round(invested), comparable && level ? round(Math.max(0, indexUnits * level.value)) : null];
    });
};

/**
 * Everything the portfolio page shows.
 * `positions` is one per investment: { type, itemId, name, entries, prices, splits, quote, info }.
 */
export const buildPortfolio = (positions, benchmark, now = Date.now() / 1000) => {
    const active = positions
        .map(position => ({ ...position, trades: toTrades(position.entries, position.prices, position.splits) }))
        .filter(position => position.trades.length);

    const holdings = active.map(({ type, itemId, name, entries, trades, quote, info }) => {
        const { units, invested, realised } = summarize(trades);
        const current = units * quote.price;
        const flows = trades.map(t => ({ time: t.time, amount: -t.amount }));
        return {
            type, itemId, name, ...info,
            units, invested, realised, current,
            costIsEstimated: entries.some(entry => entry.opening),
            price: quote.price,
            averagePrice: units ? invested / units : null,
            gain: current - invested,
            gainPercent: invested ? round((current / invested - 1) * 100) : null,
            dayChange: current - current / (1 + (quote.changePercent || 0) / 100),
            dayChangePercent: quote.changePercent ?? null,
            xirr: xirr([...flows, { time: now, amount: current }])
        };
    });

    const sum = (key) => holdings.reduce((total, holding) => total + holding[key], 0);
    const [invested, current, dayChange] = [sum('invested'), sum('current'), sum('dayChange')];
    const history = active.length ? buildHistory(active, benchmark, now) : [];
    // Prices in the history can be a little older than the quotes
    if (history.length) history.at(-1)[1] = round(current);
    const flows = active.flatMap(p => p.trades.map(t => ({ time: t.time, amount: -t.amount })));
    const benchmarkValue = history.at(-1)?.[3];

    return {
        summary: {
            invested, current, dayChange,
            dayChangePercent: current - dayChange > 0 ? round((dayChange / (current - dayChange)) * 100) : null,
            gain: current - invested,
            gainPercent: invested ? round((current / invested - 1) * 100) : null,
            realised: sum('realised'),
            xirr: xirr([...flows, { time: now, amount: current }]),
            benchmarkXirr: benchmarkValue ? xirr([...flows, { time: now, amount: benchmarkValue }]) : null
        },
        holdings: holdings.filter(h => h.units).sort((a, b) => b.current - a.current),
        history
    };
};

/** What the investments hold underneath: companies, sectors and yearly costs. `funds` maps codes to details. */
export const buildXray = (holdings, funds) => {
    const total = holdings.reduce((sum, h) => sum + h.current, 0);
    const [companies, sectors] = [new Map(), new Map()];
    let [cost, costKnownFor] = [0, 0];

    const add = (map, key, name, amount, extra) => {
        const item = map.get(key) || { name, ...extra, amount: 0, sources: 0 };
        item.amount += amount;
        item.sources++;
        map.set(key, item);
    };

    for (const holding of holdings) {
        if (holding.type === 'stock') {
            add(companies, holding.itemId, holding.name, holding.current, { symbol: holding.itemId });
            continue;
        }
        if (holding.expenseRatio !== null && holding.expenseRatio !== undefined) {
            cost += holding.current * (holding.expenseRatio / 100);
            costKnownFor += holding.current;
        }
        for (const { name, symbol, type, allocation, sector } of funds.get(holding.itemId)?.holdings || []) {
            if (type !== 'Equity' || !allocation) continue;
            const amount = holding.current * (allocation / 100);
            add(companies, symbol || companyKey(name), name, amount, { symbol });
            if (sector) add(sectors, sector, sector, amount);
        }
    }

    const top = (map, count) => [...map.values()]
        .sort((a, b) => b.amount - a.amount)
        .slice(0, count)
        .map(item => ({ ...item, amount: round(item.amount), percent: round((item.amount / total) * 100, 1) }));

    return {
        companies: top(companies, 15),
        companyCount: companies.size,
        sectors: top(sectors, 10),
        yearlyCost: round(cost),
        costPercent: costKnownFor ? round((cost / costKnownFor) * 100) : null
    };
};
