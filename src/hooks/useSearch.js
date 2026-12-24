import { useApi } from './useApi';
import { useDebounced } from './useDebounced';

/** The results of a search as one list: { type, itemId, name, detail } */
export const toResults = (data, types = ['mf', 'stock', 'etf']) => (data ? [
    ...data.funds.map(fund => ({ type: 'mf', itemId: fund.code, name: fund.name, detail: `${fund.category} • ${fund.subCategory}` })),
    ...data.stocks.map(stock => ({ type: 'stock', itemId: stock.symbol, name: stock.name, detail: `Stock • ${stock.symbol}` })),
    ...data.etfs.map(etf => ({ type: 'etf', itemId: etf.symbol, name: etf.name, detail: `ETF • ${etf.symbol}` }))
].filter(item => types.includes(item.type)) : []);

/** Searches while someone types. `waiting` is true until the results match the text. */
export const useSearch = (query) => {
    const settled = useDebounced(query.trim(), 180);
    const result = useApi(settled.length > 1 ? `/search?q=${encodeURIComponent(settled)}` : null);
    return { ...result, waiting: query.trim().length > 1 && (result.loading || settled !== query.trim()) };
};
