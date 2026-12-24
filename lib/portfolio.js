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
        // Prices are adjusted for splits, so older share counts have to be as well
        const ratio = splits.filter(split => split.time > time + DAY).reduce((product, split) => product * split.ratio, 1);
        const sign = entry.kind === 'sell' ? -1 : 1;
        return [{ time, units: sign * entry.units * ratio, amount: sign * entry.units * entry.price }];
    });
    // On the same day, buy before selling
    return trades.sort((a, b) => a.time - b.time || b.units - a.units);
};

/** Units, average cost and profit from trades. `oversold` means more was sold than was held at the time. */
export const summarize = (trades) => {
    let [units, invested, realised, oversold] = [0, 0, 0, false];
    for (const trade of trades) {
        if (trade.units >= 0) {
            units += trade.units;
            invested += trade.amount;
            continue;
        }
        if (-trade.units > units * (1 + 1e-6) + 1e-6) oversold = true;
        const sold = Math.min(-trade.units, units);
        const cost = units ? invested * (sold / units) : 0;
        realised += -trade.amount - cost;
        units -= sold;
        invested -= cost;
    }
    return units < 1e-6 ? { units: 0, invested: 0, realised, oversold } : { units, invested, realised, oversold };
};

/** Value of all investments over time, the money put in, and the same money in the NIFTY 50. */
const buildHistory = (positions, benchmark, now) => {
    const start = Math.min(...positions.flatMap(p => p.trades.map(t => t.time)));
    const step = Math.max(DAY, (now - start) / CHART_POINTS);
    const times = [];
    for (let time = start; time < now; time += step) times.push(time);
    times.push(now);

    const flows = positions.flatMap(p => p.trades);
    return times.map(time => {
        const endOfDay = time + DAY - 1; // Market prices are stamped with the time trading opened
        let [value, invested, index, comparable] = [0, 0, 0, true];
        for (const { trades, prices } of positions) {
            const past = trades.filter(t => t.time <= time);
            if (!past.length) continue;
            const held = summarize(past);
            // Before the price history starts, the last trade is the best price there is
            const price = pointAt(prices, endOfDay)?.value ?? Math.abs(past.at(-1).amount / past.at(-1).units);
            value += held.units * price;
            invested += held.invested;
        }
        const level = pointAt(benchmark, endOfDay);
        for (const flow of flows) {
            if (flow.time > time) continue;
            const then = pointAt(benchmark, flow.time + DAY - 1);
            if (then && level) index += flow.amount * (level.value / then.value);
            else comparable = false;
        }
        return [Math.round(time), round(value), round(invested), comparable ? round(Math.max(0, index)) : null];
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

    const holdings = active.map(({ type, itemId, name, trades, quote, info }) => {
        const { units, invested, realised } = summarize(trades);
        const current = units * quote.price;
        const flows = trades.map(t => ({ time: t.time, amount: -t.amount }));
        return {
            type, itemId, name, ...info,
            units, invested, realised, current,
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
