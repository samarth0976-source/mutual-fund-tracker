import { http } from './http.js';
import { companyKey } from './market.js';
import { calculateReturns } from './returns.js';

const CATALOG_URL = 'https://groww.in/v1/api/search/v1/derived/scheme';
const SCHEME_URL = 'https://groww.in/v1/api/data/mf/web/v4/scheme/search';
const NAV_URL = 'https://api.mfapi.in/mf';
const PAGE_SIZE = 2000;

const HOUR = 60 * 60 * 1000;
const CATALOG_TTL = 6 * HOUR;
const DETAILS_TTL = 12 * HOUR;
const NAV_TTL = 3 * HOUR;

const numberOrNull = (value) => (value === null || value === undefined || value === '' || isNaN(value) ? null : Number(value));

const toFund = (item) => ({
    code: String(item.scheme_code),
    name: item.fund_name || item.scheme_name,
    fundHouse: item.fund_house?.replace(/ Mutual Fund$/i, '') || null,
    category: item.category || 'Other',
    // A few funds have an internal ID here instead of a name
    subCategory: item.sub_category && !/^\d+$/.test(item.sub_category) ? item.sub_category : 'Other',
    isIndex: Boolean(item.index) || /\bindex\b/i.test(item.fund_name || ''),
    rating: numberOrNull(item.groww_rating),
    risk: item.risk || null,
    nav: numberOrNull(item.nav),
    aum: numberOrNull(item.aum),
    expenseRatio: numberOrNull(item.expense_ratio),
    return1d: numberOrNull(item.return1d),
    return6m: numberOrNull(item.return6m),
    return1y: numberOrNull(item.return1y),
    return3y: numberOrNull(item.return3y),
    return5y: numberOrNull(item.return5y),
    slug: item.search_id
});

/** Every direct-growth fund open for investment, with returns, rating and risk, from Groww. */
export const createFunds = (cache, market) => {
    const getCatalog = () => cache.get('funds', CATALOG_TTL, async () => {
        const funds = new Map();
        for (let page = 0, total = Infinity; page * PAGE_SIZE < total; page++) {
            const { data } = await http.get(CATALOG_URL, {
                timeout: 30000,
                params: {
                    available_for_investment: true, doc_type: 'scheme', plan_type: 'Direct',
                    q: '', sort_by: 3, page, size: PAGE_SIZE
                }
            });
            if (!data?.content?.length) break;
            total = data.total_results;
            for (const item of data.content) {
                if (item.scheme_code && !funds.has(String(item.scheme_code))) {
                    funds.set(String(item.scheme_code), toFund(item));
                }
            }
        }
        if (!funds.size) throw new Error('The fund list came back empty');
        return [...funds.values()];
    }, { persist: true });

    const findFund = async (code) => (await getCatalog()).value.find(fund => fund.code === String(code)) || null;

    const search = async (query, limit = 10) => {
        const words = query.toLowerCase().split(/\s+/).filter(Boolean);
        const matches = (await getCatalog()).value.filter(fund => {
            const name = fund.name.toLowerCase();
            return words.every(word => name.includes(word));
        });
        return matches
            .sort((a, b) => (b.aum || 0) - (a.aum || 0))
            .slice(0, limit)
            .map(({ code, name, subCategory }) => ({ code, name, subCategory }));
    };

    const getScheme = (fund) => cache.get(`scheme:${fund.code}`, DETAILS_TTL, async () => {
        const { data } = await http.get(`${SCHEME_URL}/${encodeURIComponent(fund.slug)}`);
        // Never show another fund's portfolio under this fund's name
        if (String(data.scheme_code) !== fund.code) {
            throw new Error(`Expected scheme ${fund.code} but received ${data.scheme_code}`);
        }
        return {
            fundManager: data.fund_manager || null,
            launchDate: data.launch_date || null,
            benchmark: data.benchmark_name || data.benchmark || null,
            exitLoad: data.exit_load || null,
            minSip: numberOrNull(data.min_sip_investment),
            minInvestment: numberOrNull(data.min_investment_amount),
            portfolioDate: data.holdings?.[0]?.portfolio_date || null,
            holdings: (data.holdings || []).map(holding => ({
                name: holding.company_name || 'Unknown',
                sector: holding.sector_name || null,
                type: holding.instrument_name || null,
                allocation: numberOrNull(holding.corpus_per)
            }))
        };
    }, { persist: true });

    /** Official daily NAVs, oldest first, for any scheme code. Null if there is no such scheme. */
    const getNavs = async (code) => {
        if (!/^\d{1,10}$/.test(code)) return null;
        const { value } = await cache.get(`navs:${code}`, NAV_TTL, async () => {
            const { data } = await http.get(`${NAV_URL}/${code}`, { validateStatus: s => s === 200 || s === 404 });
            if (!data?.meta?.scheme_name || !data.data?.length) return { meta: null, history: [] };
            const history = data.data
                .map(({ date, nav }) => {
                    const [day, month, year] = date.split('-').map(Number);
                    return { time: Date.UTC(year, month - 1, day) / 1000, value: Number(nav) };
                })
                .filter(point => point.value > 0)
                .reverse();
            return { meta: data.meta, history };
        });
        return value.meta ? value : null;
    };

    /** Funds that aren't in the list, such as regular plans or closed funds. */
    const getUnlistedFund = async (code) => {
        const navs = await getNavs(code);
        if (!navs?.history.length) return null;
        const [category, subCategory] = (navs.meta.scheme_category || '').split(/\s+-\s+/);
        return {
            code,
            name: navs.meta.scheme_name,
            fundHouse: navs.meta.fund_house?.replace(/ Mutual Fund$/i, '') || null,
            category: category.replace(/ Schemes?$/i, '') || 'Other',
            subCategory: subCategory?.replace(/ Fund$/i, '') || 'Other',
            isIndex: /\bindex\b/i.test(navs.meta.scheme_name),
            rating: null, risk: null, aum: null, expenseRatio: null,
            nav: navs.history.at(-1).value,
            ...calculateReturns(navs.history),
            holdings: []
        };
    };

    /** A fund with its holdings, plus returns for the holdings that are listed stocks. */
    const getDetails = async (code) => {
        const fund = await findFund(code);
        if (!fund) return getUnlistedFund(String(code));

        const [{ value: scheme }, stocks] = await Promise.all([
            // Without the portfolio, the rest of the page is still useful
            getScheme(fund).catch(error => {
                console.warn(`Holdings unavailable for ${fund.code}:`, error.message);
                return { value: { holdings: [], holdingsUnavailable: true } };
            }),
            market.getStockIndex().catch(error => {
                console.warn('Stock returns unavailable:', error.message);
                return null;
            })
        ]);

        return {
            ...fund,
            ...scheme,
            holdings: scheme.holdings.map(holding => {
                const stock = holding.type === 'Equity' && stocks?.byCompany.get(companyKey(holding.name));
                return stock ? {
                    ...holding,
                    symbol: stock.symbol,
                    return1m: stock.return1m,
                    return1y: stock.return1y,
                    return3y: stock.return3y
                } : holding;
            })
        };
    };

    return { getCatalog, search, getDetails, getNavs };
};
