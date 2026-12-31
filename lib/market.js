import { http, mapLimit } from './http.js';

const SCANNER_URL = 'https://scanner.tradingview.com/india/scan';
const SYMBOL_SEARCH_URL = 'https://symbol-search.tradingview.com/symbol_search/v3/';

const YAHOO_CHART_URL = 'https://query1.finance.yahoo.com/v8/finance/chart';
const COMPANY_URL = 'https://groww.in/v1/api/stocks_data/v1/company/search_id';
const COMPANY_SEARCH_URL = 'https://groww.in/v1/api/search/v3/query/global/st_p_query';

const INDEX_URL = 'https://groww.in/v1/api/stocks_data/v1/tr_live_indices/exchange';

const QUOTES_TTL = 60 * 1000;
const STOCKS_TTL = 15 * 60 * 1000;
const REFUSED_FOR = 10 * 60 * 1000; // How long to leave TradingView alone after it refused
const HISTORY_TTL = 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

// The last column is the exchange and name at Groww, which steps in when TradingView refuses
const INDICES = [
    ['NSE:NIFTY', 'NIFTY 50', 'NSE/NIFTY'],
    ['BSE:SENSEX', 'SENSEX', 'BSE/1'],
    ['NSE:BANKNIFTY', 'BANK NIFTY', 'NSE/BANKNIFTY'],
    ['NSE:CNXIT', 'NIFTY IT', 'NSE/NIFTYIT'],
    ['NSE:CNXMIDCAP', 'NIFTY MIDCAP 100', 'NSE/NIFTYMIDCAP'],
    ['NSE:CNXFINANCE', 'NIFTY FIN SERVICE', 'NSE/FINNIFTY'],
    ['NSE:NIFTYJR', 'NIFTY NEXT 50', 'NSE/NIFTYJR'],
    ['NSE:CNX500', 'NIFTY 500', 'NSE/NIFTY500'],
    ['NSE:CNXSMALLCAP', 'NIFTY SMALLCAP 100', 'NSE/NIFTYSMALL'],
    ['NSE:CNXENERGY', 'NIFTY ENERGY'],
    ['NSE:INDIAVIX', 'INDIA VIX', 'NSE/INDIAVIX']
];

// What the stock list and stock pages show, by the scanner's column names
const STOCK_COLUMNS = {
    marketCap: 'market_cap_basic',
    pe: 'price_earnings_ttm',
    pb: 'price_book_fq',
    dividendYield: 'dividends_yield',
    roe: 'return_on_equity',
    debtToEquity: 'debt_to_equity',
    volume: 'volume',
    averageVolume: 'average_volume_10d_calc',
    high52: 'price_52_week_high',
    low52: 'price_52_week_low'
};
const CRORE = 1e7;

// Yahoo's names for the indices that have a small chart
const INTRADAY = {
    'NIFTY 50': '^NSEI', SENSEX: '^BSESN', 'BANK NIFTY': '^NSEBANK', 'NIFTY IT': '^CNXIT',
    'NIFTY MIDCAP 100': 'NIFTY_MIDCAP_100.NS', 'NIFTY FIN SERVICE': 'NIFTY_FIN_SERVICE.NS'
};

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

const round = (value, digits = 2) => (typeof value === 'number' ? Number(value.toFixed(digits)) : null);

const toQuote = (row) => ({
    ticker: row.ticker,
    symbol: row.name,
    exchange: row.ticker.split(':')[0],
    name: row.description,
    price: row.close,
    change: row.change_abs,
    changePercent: row.change
});

/** Prices never move this much in a day here. It means a split or bonus issue wasn't adjusted for. */
export const hasFalseJump = (prices) =>
    prices.some(({ close }, i) => i > 0 && (close / prices[i - 1].close < 0.6 || close / prices[i - 1].close > 1.6));

const toCompany = ({ header, details, fundamentals, financialStatementV2, financialStatement, shareholdingPatternV2, similarAssets }) => {
    const fact = (name) => fundamentals?.find(f => f.name === name)?.value ?? null;
    const statements = financialStatementV2?.CONSOLIDATED?.length ? financialStatementV2.CONSOLIDATED : financialStatement;
    return {
        name: header.displayName,
        industry: header.industryName || null,
        about: details?.businessSummary?.trim() || null,
        founded: details?.foundedYear || null,
        industryPe: fact('Industry P/E'),
        bookValue: fact('Book Value'),
        eps: fact('EPS(TTM)'),
        faceValue: fact('Face Value'),
        // In crore rupees
        financials: (statements || []).map(({ title, yearly, quarterly }) => ({
            title, yearly: Object.entries(yearly || {}), quarterly: Object.entries(quarterly || {})
        })),
        shareholding: Object.entries(shareholdingPatternV2?.data || {}).map(([quarter, share]) => ({ quarter, ...share })),
        peers: (similarAssets?.peerList || []).slice(0, 6).map(({ companyHeader: peer }) => ({
            name: peer.displayName, symbol: (peer.nseScriptCode || peer.bseScriptCode || '').replace(/[&-]/g, '_')
        })).filter(peer => peer.symbol)
    };
};

/** TradingView writes M&M as M_M and BAJAJ-AUTO as BAJAJ_AUTO. Returns what the other sources may call it. */
export const spellingsOf = (symbol) => (symbol.includes('_') ? [symbol.replace(/_/g, '&'), symbol.replace(/_/g, '-')] : [symbol]);

/** Splits from Yahoo, as { time in seconds, ratio of new shares to old } */
const toSplits = (events) => Object.values(events?.splits || {}).map(split => ({ time: split.date, ratio: split.numerator / split.denominator }));

const QUARTERLY = ['total_revenue', 'net_income', 'ebitda', 'earnings_per_share_diluted'];
const YEARLY = ['total_assets', 'net_income', 'total_debt', 'free_cash_flow', 'gross_profit', 'dps_common_stock_prim_issue', 'total_revenue'];

/** Company results: lists of up to 32 quarters or 20 years, newest first, and what is needed to read them */
export const RESULT_COLUMNS = [
    'sector', 'market_cap_basic', 'total_shares_outstanding_current', 'fiscal_period_end_fq', 'fiscal_period_end_fy',
    ...QUARTERLY.map(name => `${name}_fq_h`), ...YEARLY.map(name => `${name}_fy_h`)
];

export const createMarket = (cache) => {
    const loadIndices = async () => {
        const rows = await scan(['name', 'description', 'close', 'change', 'change_abs'], {
            symbols: { tickers: INDICES.map(([ticker]) => ticker) }
        });
        const quotes = new Map(rows.map(row => [row.ticker, toQuote(row)]));
        const indices = INDICES
            .filter(([ticker]) => quotes.has(ticker))
            .map(([ticker, name]) => ({ ...quotes.get(ticker), name }));
        if (!indices.length) throw new Error('No index data returned');
        return indices;
    };

    /** The same from Groww, without an index it doesn't have */
    const loadIndicesElsewhere = async () => {
        const quotes = await mapLimit(INDICES.filter(([, , place]) => place), 4, async ([ticker, name, place]) => {
            const [exchange, symbol] = place.split('/');
            const { data } = await http.get(`${INDEX_URL}/${exchange}/segment/CASH/${symbol}/latest`);
            const { value: price, close } = data;
            return { ticker, symbol: ticker.split(':')[1], exchange, name, price, change: price - close, changePercent: (price / close - 1) * 100 };
        });
        return quotes.filter(({ price, changePercent }) => price > 0 && Number.isFinite(changePercent));
    };

    let refusedUntil = 0;
    const getIndices = () => cache.get('indices', QUOTES_TTL, async () => {
        let problem = null;
        if (Date.now() >= refusedUntil) {
            try {
                return await loadIndices();
            } catch (error) {
                problem = error;
                refusedUntil = Date.now() + REFUSED_FOR;
                console.warn('Index prices come from the backup source for 10 minutes:', error.message);
            }
        }
        const indices = await loadIndicesElsewhere().catch(error => { throw problem || error; });
        if (!indices.length) throw problem || new Error('No index data returned');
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
                ['name', 'description', 'close', 'change', 'change_abs', ...RETURN_COLUMNS, 'sector', 'isin', ...Object.values(STOCK_COLUMNS)],
                { filter: [{ left: 'type', operation: 'equal', right: 'stock' }], range: [0, 20000] }
            );
            const bySymbol = new Map();
            const byCompany = new Map();
            for (const row of rows) {
                const stock = {
                    ...toQuote(row),
                    sector: row.sector,
                    isin: row.isin,
                    ...toReturns(row),
                    ...Object.fromEntries(Object.entries(STOCK_COLUMNS).map(([key, column]) => [key, round(row[column])])),
                    marketCap: row.market_cap_basic ? round(row.market_cap_basic / CRORE, 0) : null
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

    /** NSE stocks with a market value, largest first, for the stock explorer. */
    const getStocks = () => cache.get('stock-list', STOCKS_TTL, async () => {
        const { bySymbol } = await getStockIndex();
        return [...bySymbol.values()]
            .filter(stock => stock.exchange === 'NSE' && stock.marketCap && stock.price)
            .sort((a, b) => b.marketCap - a.marketCap)
            .map(({ symbol, name, sector, price, changePercent, return1y, return3y, ...stock }) => ({
                symbol, name, sector, price,
                changePercent: round(changePercent),
                return1y: round(return1y, 1),
                return3y: round(return3y, 1),
                ...Object.fromEntries(Object.keys(STOCK_COLUMNS).map(key => [key, stock[key]]))
            }));
    });

    /** Follows renamed companies: Groww's ID "zomato-ltd" leads to the symbol ETERNAL. */
    const findByCompanyId = async (id) => {
        const { value } = await cache.get(`company-symbol:${id}`, 7 * DAY, async () => {
            const { data } = await http.get(`${COMPANY_URL}/${encodeURIComponent(id)}`, {
                validateStatus: status => status === 200 || status === 404
            });
            return { isin: data?.header?.isin || null, symbol: data?.header?.nseScriptCode || null };
        }, { persist: true });
        const { bySymbol } = await getStockIndex();
        const stock = value.symbol && bySymbol.get(value.symbol.replace(/[&-]/g, '_'));
        // The code belongs to this company only if the security number agrees
        return stock && (!stock.isin || !value.isin || stock.isin === value.isin) ? stock : null;
    };

    /** Business summary, results, shareholding and similar companies. Null if there is no match. */
    const getCompany = async ({ symbol, isin, name }) => {
        const { value } = await cache.get(`company2:${symbol}`, DAY / 2, async () => {
            let match = null;
            // Short symbols such as LT find other things, so try the name after that
            for (const query of [symbol.replace(/_/g, '&'), name?.replace(/\b(limited|ltd)\b\.?/i, '').trim()]) {
                if (!query || match) continue;
                const { data: found } = await http.get(COMPANY_SEARCH_URL, { params: { page: 0, size: 5, web: true, query } });
                match = found?.data?.content?.find(c => c.entity_type === 'Stocks' && c.isin && c.isin === isin);
            }
            if (!match) return null;
            const { data } = await http.get(`${COMPANY_URL}/${encodeURIComponent(match.search_id)}`);
            return toCompany(data);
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
            `${YAHOO_CHART_URL}/${encodeURIComponent(symbol)}.${suffix}`,
            { params: { range: '10y', interval: '1d', events: 'split' } }
        );
        const { timestamp = [], indicators, events } = data.chart.result[0];
        return {
            prices: timestamp.map((time, i) => ({ time, close: indicators.quote[0].close[i] })),
            splits: Object.values(events?.splits || {}).map(split => ({ time: split.date, ratio: split.numerator / split.denominator }))
        };
    };

    const fromGroww = async (symbol, exchange) => {
        const { data } = await http.get(
            `https://groww.in/v1/api/charting_service/v2/chart/exchange/${exchange}/segment/CASH/${encodeURIComponent(symbol)}/5y`,
            { params: { intervalInDays: 1 } }
        );
        return { prices: data.candles.map(([time, , , , close]) => ({ time, close })), splits: [] };
    };

    /**
     * Up to ten years of daily closing prices, oldest first, and the share splits in that time.
     * Prices are adjusted for the splits. Empty if no source has them.
     */
    const getHistory = async ({ ticker, symbol, exchange }) => {
        try {
            const { value } = await cache.get(`history:${ticker}`, HISTORY_TTL, async () => {
                let best = null;
                for (const source of [fromYahoo, fromGroww]) {
                    for (const spelling of spellingsOf(symbol)) {
                        try {
                            const { prices, splits } = await source(spelling, exchange);
                            const history = { prices: prices.filter(p => p.close > 0), splits: best?.splits || splits };
                            if (history.prices.length < 2) continue;
                            if (!hasFalseJump(history.prices)) return history;
                            best ||= history;
                        } catch {
                            // Try the next spelling or source
                        }
                    }
                }
                if (best) return best;
                throw new Error(`No price history for ${ticker}`);
            }, { large: true });
            return value;
        } catch (error) {
            console.warn(error.message);
            return { prices: [], splits: [] };
        }
    };

    /** Up to five years of daily [seconds, open, high, low, close], oldest first, and the splits. Prices are adjusted for them. */
    const getCandles = async ({ ticker, symbol, exchange }) => {
        const { value } = await cache.get(`candles:${ticker}`, HISTORY_TTL, async () => {
            const loadYahoo = async (spelling) => {
                const { data } = await http.get(`${YAHOO_CHART_URL}/${encodeURIComponent(spelling)}.${exchange === 'BSE' ? 'BO' : 'NS'}`, {
                    params: { range: '5y', interval: '1d', events: 'split' }
                });
                const { timestamp = [], indicators, events } = data.chart.result[0];
                const { open, high, low, close } = indicators.quote[0];
                return {
                    candles: timestamp.map((time, i) => [time, open[i], high[i], low[i], close[i]]),
                    splits: toSplits(events)
                };
            };
            const loadGroww = async (spelling) => {
                const { data } = await http.get(
                    `https://groww.in/v1/api/charting_service/v2/chart/exchange/${exchange}/segment/CASH/${encodeURIComponent(spelling)}/5y`,
                    { params: { intervalInDays: 1 } }
                );
                return { candles: data.candles.map(candle => candle.slice(0, 5)), splits: [] };
            };
            let splits = [];
            for (const [load, spelling] of [loadYahoo, loadGroww].flatMap(source => spellingsOf(symbol).map(name => [source, name]))) {
                try {
                    const result = await load(spelling);
                    const candles = result.candles.filter(candle => candle.every(number => number > 0));
                    splits = splits.length ? splits : result.splits;
                    if (candles.length > 60 && !hasFalseJump(candles.map(([, , , , close]) => ({ close })))) return { candles, splits };
                } catch {
                    // Try the next source
                }
            }
            return { candles: [], splits };
        }, { large: true });
        return value;
    };

    /** Weekly [seconds, close, close with dividends, volume] for the last two years, and any splits. Not kept in memory. */
    const loadWeekly = async (symbol) => {
        for (const spelling of spellingsOf(symbol)) {
            const response = await http.get(`${YAHOO_CHART_URL}/${encodeURIComponent(spelling)}.NS`, { params: { range: '2y', interval: '1wk', events: 'split' } })
                .catch(error => {
                    // Not known by this name, so try the next one
                    if (error.response?.status === 404 && spelling !== spellingsOf(symbol).at(-1)) return null;
                    throw error;
                });
            if (!response) continue;
            const { timestamp = [], indicators, events } = response.data.chart.result[0];
            const { close, volume } = indicators.quote[0];
            const adjusted = indicators.adjclose?.[0].adjclose || close;
            return { bars: timestamp.map((time, i) => [time, close[i], adjusted[i], volume[i]]).filter(([, price]) => price > 0), splits: toSplits(events) };
        }
    };

    /** The latest results of the largest companies on NSE, by symbol, with RESULT_COLUMNS. Several megabytes, so not kept in memory. */
    const loadResults = async (count = 1200) => {
        const pages = await Promise.all(Array.from({ length: Math.ceil(count / 300) }, (_, i) => scan(['name', ...RESULT_COLUMNS], {
            filter: [{ left: 'exchange', operation: 'equal', right: 'NSE' }, { left: 'type', operation: 'equal', right: 'stock' }, { left: 'is_primary', operation: 'equal', right: true }],
            sort: { sortBy: 'market_cap_basic', sortOrder: 'desc' }, range: [i * 300, (i + 1) * 300]
        })));
        return new Map(pages.flat().map(row => [row.name, row]));
    };

    /** Daily [seconds, price] for as long as Yahoo has them. Not kept in memory. */
    const loadDaily = async (symbol) => {
        const { prices } = await fromYahoo(symbol, 'NSE');
        const found = prices.filter(p => p.close > 0);
        return hasFalseJump(found) ? [] : found.map(({ time, close }) => [time, close]);
    };

    /** NIFTY 50 closing values since 2007, oldest first, to compare investments with. */
    const getBenchmark = () => cache.get('benchmark2', HISTORY_TTL, async () => {
        const { data } = await http.get(`${YAHOO_CHART_URL}/${encodeURIComponent('^NSEI')}`, {
            params: { period1: Date.UTC(2007, 0) / 1000, period2: Math.floor(Date.now() / 1000), interval: '1d' }
        });
        const { timestamp, indicators } = data.chart.result[0];
        return timestamp.map((time, i) => ({ time, value: indicators.quote[0].close[i] })).filter(p => p.value > 0);
    }, { persist: true });

    /** Today's movement of the main indices, as [seconds, value], for small charts. */
    const getIntraday = () => cache.get('intraday', 5 * 60 * 1000, async () => {
        const charts = await Promise.all(Object.entries(INTRADAY).map(async ([name, symbol]) => {
            try {
                const { data } = await http.get(`${YAHOO_CHART_URL}/${encodeURIComponent(symbol)}`, { params: { range: '1d', interval: '5m' } });
                const { timestamp = [], indicators, meta } = data.chart.result[0];
                const points = timestamp.map((time, i) => [time, round(indicators.quote[0].close[i])]).filter(([, value]) => value);
                return [name, { points, previousClose: meta.chartPreviousClose }];
            } catch {
                return null; // The index itself is still shown
            }
        }));
        const found = charts.filter(chart => chart?.[1].points.length > 1);
        if (!found.length) throw new Error('No intraday data returned');
        return Object.fromEntries(found);
    });

    /** Stocks and ETFs matching what someone typed: symbols first, then names, larger companies first. */
    const search = async (query, limit = 6) => {
        const text = query.toLowerCase();
        const words = text.split(/\s+/).filter(Boolean);
        const rank = ({ symbol, name }) => {
            const [s, n] = [symbol.toLowerCase(), name.toLowerCase()];
            if (s === text) return 0;
            if (s.startsWith(text)) return 1;
            if (n.startsWith(text)) return 2;
            return words.every(word => n.includes(word) || s.includes(word)) ? 3 : null;
        };
        const find = (items, size) => items
            .map(item => ({ item, rank: rank(item) }))
            .filter(match => match.rank !== null)
            .sort((a, b) => a.rank - b.rank || (b.item[size] || 0) - (a.item[size] || 0))
            .slice(0, limit)
            .map(({ item: { symbol, name, price, changePercent } }) => ({ symbol, name, price, changePercent }));
        const [stocks, etfs] = await Promise.all([getStocks(), getEtfs()]);
        return { stocks: find(stocks.value, 'marketCap'), etfs: find(etfs.value, 'valueTraded') };
    };

    return {
        getIndices, getEtfs, getStockIndex, getStocks, findSecurity, findByCompanyId, getCompany,
        getHistory, getCandles, loadWeekly, loadResults, loadDaily, getBenchmark, getIntraday, search
    };
};
