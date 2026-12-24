import { http } from './http.js';

const SCANNER_URL = 'https://scanner.tradingview.com/india/scan';
const SYMBOL_SEARCH_URL = 'https://symbol-search.tradingview.com/symbol_search/v3/';

const QUOTES_TTL = 60 * 1000;
const STOCKS_TTL = 15 * 60 * 1000;
const HISTORY_TTL = 60 * 60 * 1000;

const INDICES = [
    ['NSE:NIFTY', 'NIFTY 50'],
    ['BSE:SENSEX', 'SENSEX'],
    ['NSE:BANKNIFTY', 'BANK NIFTY'],
    ['NSE:CNXIT', 'NIFTY IT'],
    ['NSE:CNXMIDCAP', 'NIFTY MIDCAP 100'],
    ['NSE:CNXFINANCE', 'NIFTY FIN SERVICE']
];

const IGNORED_WORDS = /\b(limited|ltd|the|india|company|co|corporation|corp|inc|plc|of|eq)\b/g;

/** Reduces a company name to what identifies it: "Reliance Industries Ltd." -> "relianceindustries" */
export const companyKey = (name) => name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(IGNORED_WORDS, ' ')
    .replace(/\s+/g, '');

// The search also returns loosely related companies, so the names must start the same way
const isSameCompany = (a, b) => Math.min(a.length, b.length) >= 6 && (a.startsWith(b) || b.startsWith(a));

/**
 * Returns, leaving out periods from before the stock was listed. The scanner fills those with
 * the return since listing, so a period that equals the next longer one isn't real.
 */
const RETURN_COLUMNS = ['Perf.1M', 'Perf.3M', 'Perf.Y', 'Perf.3Y', 'Perf.5Y'];
const toReturns = (row) => ({
    return1m: row['Perf.1M'] === row['Perf.3M'] ? null : row['Perf.1M'],
    return1y: row['Perf.Y'] === row['Perf.3Y'] ? null : row['Perf.Y'],
    return3y: row['Perf.3Y'] === row['Perf.5Y'] ? null : row['Perf.3Y']
});

const scan = async (columns, query) => {
    const { data } = await http.post(SCANNER_URL, { columns, ...query });
    if (!Array.isArray(data?.data)) throw new Error('Unexpected market data response');
    return data.data.map(({ s: ticker, d: values }) => ({
        ticker,
        ...Object.fromEntries(columns.map((column, i) => [column, values[i]]))
    }));
};

const toQuote = (row) => ({
    ticker: row.ticker,
    symbol: row.name,
    exchange: row.ticker.split(':')[0],
    name: row.description,
    price: row.close,
    change: row.change_abs,
    changePercent: row.change
});

export const createMarket = (cache) => {
    const getIndices = () => cache.get('indices', QUOTES_TTL, async () => {
        const rows = await scan(['name', 'description', 'close', 'change', 'change_abs'], {
            symbols: { tickers: INDICES.map(([ticker]) => ticker) }
        });
        const quotes = new Map(rows.map(row => [row.ticker, toQuote(row)]));
        const indices = INDICES
            .filter(([ticker]) => quotes.has(ticker))
            .map(([ticker, name]) => ({ ...quotes.get(ticker), name }));
        if (!indices.length) throw new Error('No index data returned');
        return indices;
    });

    const getEtfs = () => cache.get('etfs', QUOTES_TTL, async () => {
        const rows = await scan(
            ['name', 'description', 'close', 'change', 'change_abs', ...RETURN_COLUMNS,
                'expense_ratio', 'Value.Traded', 'asset_class.tr', 'focus.tr', 'typespecs'],
            {
                filter: [
                    { left: 'type', operation: 'equal', right: 'fund' },
                    { left: 'exchange', operation: 'equal', right: 'NSE' }
                ],
                sort: { sortBy: 'Value.Traded', sortOrder: 'desc' },
                range: [0, 1000]
            }
        );
        return rows
            .filter(row => row.typespecs?.includes('etf') && row.close !== null)
            .map(row => ({
                ...toQuote(row),
                assetClass: row['asset_class.tr'],
                focus: row['focus.tr'],
                expenseRatio: row.expense_ratio,
                valueTraded: row['Value.Traded'],
                ...toReturns(row)
            }));
    });

    // Every listed stock, found by ticker symbol or by company name
    const getStockIndex = async () => {
        const { value } = await cache.get('stocks', STOCKS_TTL, async () => {
            const rows = await scan(
                ['name', 'description', 'close', 'change', 'change_abs', ...RETURN_COLUMNS, 'sector'],
                { filter: [{ left: 'type', operation: 'equal', right: 'stock' }], range: [0, 20000] }
            );
            const bySymbol = new Map();
            const byCompany = new Map();
            for (const row of rows) {
                const stock = {
                    ...toQuote(row),
                    sector: row.sector,
                    ...toReturns(row)
                };
                // Most companies are listed on both exchanges; prefer NSE
                for (const [map, key] of [[bySymbol, stock.symbol], [byCompany, companyKey(stock.name)]]) {
                    if (key && (!map.has(key) || stock.exchange === 'NSE')) map.set(key, stock);
                }
            }
            return { bySymbol, byCompany };
        });
        return value;
    };

    const searchSymbols = async (text) => {
        const { data } = await http.get(SYMBOL_SEARCH_URL, {
            params: { text, country: 'IN', search_type: 'stocks' },
            headers: { Origin: 'https://www.tradingview.com' }
        });
        return (data?.symbols || [])
            .filter(s => ['NSE', 'BSE'].includes(s.exchange))
            .map(s => s.symbol.replace(/<\/?em>/g, ''));
    };

    /** Finds a stock or ETF by ticker symbol or company name. Returns null if there is no match. */
    const findSecurity = async (text) => {
        const { bySymbol, byCompany } = await getStockIndex();
        const symbol = text.trim().toUpperCase();

        const stock = bySymbol.get(symbol) || byCompany.get(companyKey(text));
        if (stock) return { ...stock, type: 'stock' };

        const etf = (await getEtfs()).value.find(e => e.symbol === symbol);
        if (etf) return { ...etf, type: 'etf' };

        // Fund reports spell some names differently, such as "KPR Mills" for "K.P.R. Mill"
        const key = companyKey(text);
        if (key.length < 4) return null;
        const words = text.replace(/\b(limited|ltd)\b\.?/gi, ' ').trim();
        const { value: symbols } = await cache.get(`symbols:${key}`, 24 * HISTORY_TTL, () => searchSymbols(words));
        const match = [...symbols.map(s => bySymbol.get(s)), ...byCompany.values()]
            .find(candidate => candidate && isSameCompany(companyKey(candidate.name), key));
        return match ? { ...match, type: 'stock' } : null;
    };

    const fromYahoo = async (symbol, exchange) => {
        const suffix = exchange === 'BSE' ? 'BO' : 'NS';
        const { data } = await http.get(
            `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}.${suffix}`,
            { params: { range: '5y', interval: '1d' } }
        );
        const { timestamp = [], indicators } = data.chart.result[0];
        return timestamp.map((time, i) => ({ time, close: indicators.quote[0].close[i] }));
    };

    const fromGroww = async (symbol, exchange) => {
        const { data } = await http.get(
            `https://groww.in/v1/api/charting_service/v2/chart/exchange/${exchange}/segment/CASH/${encodeURIComponent(symbol)}/5y`,
            { params: { intervalInDays: 1 } }
        );
        return data.candles.map(([time, , , , close]) => ({ time, close }));
    };

    /** Up to five years of daily closing prices, oldest first. Empty if no source has them. */
    const getHistory = async ({ ticker, symbol, exchange }) => {
        // TradingView writes M&M as M_M and BAJAJ-AUTO as BAJAJ_AUTO
        const spellings = symbol.includes('_') ? [symbol.replace(/_/g, '&'), symbol.replace(/_/g, '-')] : [symbol];
        try {
            const { value } = await cache.get(`history:${ticker}`, HISTORY_TTL, async () => {
                for (const source of [fromYahoo, fromGroww]) {
                    for (const spelling of spellings) {
                        try {
                            const history = (await source(spelling, exchange)).filter(p => p.close > 0);
                            if (history.length > 1) return history;
                        } catch {
                            // Try the next spelling or source
                        }
                    }
                }
                throw new Error(`No price history for ${ticker}`);
            });
            return value;
        } catch (error) {
            console.warn(error.message);
            return [];
        }
    };

    return { getIndices, getEtfs, getStockIndex, findSecurity, getHistory };
};
