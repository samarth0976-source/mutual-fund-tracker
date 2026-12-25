import { http, mapLimit } from './http.js';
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

// The law caps yearly costs well below these, so anything higher is a mistake in the source
const MAX_INDEX_EXPENSE = 1.5;
const MAX_EXPENSE = 3;

const toExpenseRatio = (item) => {
    const ratio = numberOrNull(item.expense_ratio);
    return ratio !== null && ratio <= (item.index ? MAX_INDEX_EXPENSE : MAX_EXPENSE) ? ratio : null;
};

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
    expenseRatio: toExpenseRatio(item),
    return1d: numberOrNull(item.return1d),
    return3m: numberOrNull(item.return3m),
    return6m: numberOrNull(item.return6m),
    return1y: numberOrNull(item.return1y),
    return3y: numberOrNull(item.return3y),
    return5y: numberOrNull(item.return5y),
    minSip: numberOrNull(item.min_sip_investment),
    minOnce: numberOrNull(item.min_investment_amount),
    slug: item.search_id
});

const MAX_DIFFERENCE = 3;

/**
 * Returns from the official NAVs, so they match the chart. The list can be a few days behind.
 * Over long periods a large difference means the fund was merged into another one, and
 * the list then has the right history.
 */
const officialReturns = (fund, navs) => {
    if (!navs?.history.length) return {};
    const { return1d, return6m, ...long } = calculateReturns(navs.history);
    const last = navs.history.at(-1);
    return {
        nav: last.value,
        navDate: new Date(last.time * 1000).toISOString().slice(0, 10),
        return1d: return1d ?? fund.return1d,
        return6m: return6m ?? fund.return6m,
        ...Object.fromEntries(Object.entries(long).map(([period, value]) =>
            [period, value !== null && fund[period] !== null && Math.abs(value - fund[period]) <= MAX_DIFFERENCE ? value : fund[period]]))
    };
};

/** One entry per company, adding up shares held in several ways */
const byCompany = (holdings) => {
    const companies = new Map();
    for (const { name, symbol, type, allocation, sector } of holdings) {
        if (type !== 'Equity' || !allocation) continue;
        const key = symbol || companyKey(name);
        const company = companies.get(key) || { name, symbol, sector, allocation: 0 };
        company.allocation += allocation;
        companies.set(key, company);
    }
    return companies;
};

/** The overlap of two portfolios is the smaller of the two shares, added up over common companies. */
export const findOverlap = (a, b) => {
    const [first, second] = [byCompany(a), byCompany(b)];
    const common = [...first]
        .filter(([key]) => second.has(key))
        .map(([key, { name, symbol, allocation }]) => ({ name, symbol, a: allocation, b: second.get(key).allocation }))
        .sort((x, y) => Math.min(y.a, y.b) - Math.min(x.a, x.b));
    return {
        percent: Math.round(common.reduce((sum, c) => sum + Math.min(c.a, c.b), 0) * 10) / 10,
        commonCount: common.length,
        common: common.slice(0, 15)
    };
};

/** Every direct-growth fund open for investment, with returns, rating and risk, from Groww. */
export const createFunds = (cache, market) => {
    const getCatalog = () => cache.get('funds2', CATALOG_TTL, async () => {
        const funds = new Map();
        const planNames = new Map();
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
                    planNames.set(String(item.scheme_code), item.scheme_name?.replace(/\s*-?\s*Direct(\s+Plan)?\s*-?\s*Growth.*$/i, '').trim());
                }
            }
        }
        if (!funds.size) throw new Error('The fund list came back empty');

        // Some fund houses use one name for several plans, such as an equity and a debt one
        const uses = Map.groupBy(funds.values(), fund => fund.name);
        for (const fund of funds.values()) {
            if (uses.get(fund.name).length > 1) fund.name = planNames.get(fund.code) || fund.name;
        }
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
            .map(({ code, name, category, subCategory, return1y }) => ({ code, name, category, subCategory, return1y }));
    };

    const getScheme = (fund) => cache.get(`scheme2:${fund.code}`, DETAILS_TTL, async () => {
        const { data } = await http.get(`${SCHEME_URL}/${encodeURIComponent(fund.slug)}`);
        // Never show another fund's portfolio under this fund's name
        if (String(data.scheme_code) !== fund.code) {
            throw new Error(`Expected scheme ${fund.code} but received ${data.scheme_code}`);
        }
        const stats = data.return_stats?.[0] || {};
        return {
            fundManager: data.fund_manager || null,
            managers: (data.fund_manager_details || []).map(manager => ({
                name: manager.person_name, since: manager.date_from || null,
                education: manager.education || null, experience: manager.experience || null
            })),
            isin: data.isin || null,
            taxImpact: data.category_info?.tax_impact || null,
            stampDuty: data.stamp_duty || null,
            lockInYears: numberOrNull(data.lock_in?.years),
            // Over three years, against the fund's own benchmark
            ratios: {
                alpha: numberOrNull(stats.alpha), beta: numberOrNull(stats.beta),
                sharpe: numberOrNull(stats.sharpe_ratio), sortino: numberOrNull(stats.sortino_ratio),
                deviation: numberOrNull(stats.standard_deviation)
            },
            categoryReturns: {
                return1y: numberOrNull(stats.cat_return1y), return3y: numberOrNull(stats.cat_return3y), return5y: numberOrNull(stats.cat_return5y)
            },
            ranks: Object.fromEntries([['return1y', '1yr'], ['return3y', '3yr'], ['return5y', '5yr']].map(([key, name]) => [key,
                stats[`rank${name}`] && stats[`rank_count${name}`] ? { rank: stats[`rank${name}`], of: stats[`rank_count${name}`] } : null])),
            launchDate: data.launch_date || null,
            benchmark: data.benchmark_name || data.benchmark || null,
            exitLoad: data.exit_load || null,
            minSip: numberOrNull(data.min_sip_investment),
            minInvestment: numberOrNull(data.min_investment_amount),
            portfolioDate: data.holdings?.[0]?.portfolio_date || null,
            holdings: (data.holdings || []).map(holding => ({
                name: holding.company_name || 'Unknown',
                companyId: holding.stock_search_id || null,
                sector: holding.sector_name || null,
                type: holding.instrument_name || null,
                allocation: numberOrNull(holding.corpus_per)
            }))
        };
    }, { persist: true });

    /** Fetches official daily NAVs, oldest first, without keeping them. `meta` is null if there is no such scheme. */
    const loadNavs = async (code) => {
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
    };

    /** The same for any scheme code, kept for a few hours. Null if there is no such scheme. */
    const getNavs = async (code) => {
        if (!/^\d{1,10}$/.test(code)) return null;
        const { value } = await cache.get(`navs:${code}`, NAV_TTL, () => loadNavs(code), { large: true });
        return value.meta ? value : null;
    };

    /** Scheme codes by ISIN, the unique code on statements, for every plan including regular ones. */
    const getIsins = async () => {
        const { value } = await cache.get('isins', 24 * HOUR, async () => {
            const [{ data }, catalog] = await Promise.all([http.get(NAV_URL, { timeout: 40000 }), getCatalog().catch(() => ({ value: [] }))]);
            const listed = new Set(catalog.value.map(fund => fund.code));
            const codes = new Map();
            for (const { schemeCode, schemeName, isinGrowth, isinDivReinvestment } of data) {
                const code = String(schemeCode);
                for (const isin of [isinGrowth, isinDivReinvestment]) {
                    // A few codes were reused. Prefer funds that are open, then the newest.
                    if (isin && !listed.has(codes.get(isin)?.code)) codes.set(isin, { code, name: schemeName });
                }
            }
            if (!codes.size) throw new Error('The ISIN list came back empty');
            return codes;
        });
        return value;
    };

    /** The funds for these ISINs: { isin: { code, name } }. Unknown ones are left out. */
    const findByIsin = async (isins) => {
        const [codes, { value: catalog }] = await Promise.all([getIsins(), getCatalog()]);
        const names = new Map(catalog.map(fund => [fund.code, fund.name]));
        return Object.fromEntries(isins.filter(isin => codes.has(isin)).map(isin => {
            const { code, name } = codes.get(isin);
            return [isin, { code, name: names.get(code) || name }];
        }));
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

        const [{ value: scheme }, stocks, navs] = await Promise.all([
            // Without the portfolio, the rest of the page is still useful
            getScheme(fund).catch(error => {
                console.warn(`Holdings unavailable for ${fund.code}:`, error.message);
                return { value: { holdings: [], holdingsUnavailable: true } };
            }),
            market.getStockIndex().catch(error => {
                console.warn('Stock returns unavailable:', error.message);
                return null;
            }),
            getNavs(fund.code).catch(() => null)
        ]);

        return {
            ...fund,
            ...officialReturns(fund, navs),
            ...scheme,
            holdings: await mapLimit(scheme.holdings, 8, async ({ companyId, ...holding }) => {
                if (holding.type !== 'Equity' || !stocks) return holding;
                const stock = stocks.byCompany.get(companyKey(holding.name))
                    || (companyId && await market.findByCompanyId(companyId).catch(() => null));
                return stock ? {
                    ...holding,
                    symbol: stock.symbol,
                    changePercent: stock.changePercent,
                    return1y: stock.return1y,
                    return3y: stock.return3y
                } : holding;
            })
        };
    };

    /** How much of each pair of funds is invested in the same companies, and in which ones. */
    const getOverlap = async (codes) => {
        const funds = (await Promise.all(codes.map(getDetails))).filter(Boolean);
        return {
            funds: funds.map(({ code, name }) => ({ code, name })),
            pairs: funds.flatMap((a, i) => funds.slice(i + 1).map(b => ({ a: a.code, b: b.code, ...findOverlap(a.holdings, b.holdings) })))
        };
    };

    return { getCatalog, search, getDetails, getNavs, loadNavs, getOverlap, findByIsin };
};
