// Market data code, run against saved examples of what each source sends. No network needed.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createCache } from '../lib/cache.js';
import { listPages, toSitemap } from '../lib/sitemap.js';
import { createFunds, findOverlap } from '../lib/funds.js';
import { http } from '../lib/http.js';
import { createIpos } from '../lib/ipo.js';
import { companyKey, createMarket, hasFalseJump } from '../lib/market.js';
import { parseNews } from '../lib/news.js';
import { calculateReturns } from '../lib/returns.js';
import { calendarReturns, compareFrom, maxDrawdown, rollingReturns, summarizeRolling } from '../src/utils/analytics.js';
import { afterInflation, backtest, monthlyForGoal, projectSip, projectWithdrawals } from '../src/utils/finance.js';
import { changePercent, coversPeriod, slicePeriod } from '../src/utils/history.js';
import { sortBy } from '../src/utils/sort.js';
import { squarify } from '../src/utils/squarify.js';

const DAY = 24 * 60 * 60;
const seconds = (date) => Date.parse(date) / 1000;

// A price on every weekday, from `price(yearsSinceStart)`
const weekdays = (from, to, price) => {
    const points = [];
    for (let time = seconds(from); time <= seconds(to); time += DAY) {
        if (![0, 6].includes(new Date(time * 1000).getUTCDay())) {
            points.push({ time, value: price((time - seconds(from)) / (365.25 * DAY)) });
        }
    }
    return points;
};

let responses;
beforeEach(() => {
    responses = new Map();
    http.defaults.adapter = async (config) => {
        const match = [...responses].find(([url]) => config.url.startsWith(url));
        if (!match) throw new Error(`Unexpected request: ${config.url}`);
        const data = typeof match[1] === 'function' ? match[1](config) : match[1];
        return { data, status: 200, statusText: 'OK', headers: {}, config };
    };
});

const SCANNER = 'https://scanner.tradingview.com';
const scannerRow = (ticker, description, values = {}) => (config) => {
    const { columns } = JSON.parse(config.data);
    const row = { name: ticker.split(':')[1], description, close: 100, change: 1, change_abs: 1, ...values };
    return { s: ticker, d: columns.map(column => row[column] ?? null) };
};
const scanner = (...rows) => (config) => ({ data: rows.map(row => row(config)) });

test('returns use calendar dates and are per year beyond one year', () => {
    const returns = calculateReturns(weekdays('2019-01-01', '2026-12-23', years => 100 * 1.12 ** years));
    for (const period of ['return1y', 'return3y', 'return5y']) assert.ok(Math.abs(returns[period] - 12) < 0.2, period);
    assert.ok(Math.abs(returns.return6m - 5.8) < 0.3);
});

test('returns are missing, not invented, when a fund is too young', () => {
    const returns = calculateReturns(weekdays('2026-02-02', '2026-12-23', years => 100 + years));
    assert.equal(typeof returns.return6m, 'number');
    assert.deepEqual([returns.return1y, returns.return3y, returns.return5y], [null, null, null]);
    assert.equal(calculateReturns([]).return1d, null);
});

test('chart periods cover the right dates', () => {
    const points = weekdays('2020-01-01', '2026-12-23', years => 100 * 1.1 ** years).map(p => [p.time, p.value]);
    assert.ok(Math.abs(changePercent(slicePeriod(points, '1Y')) - 10) < 0.2);
    assert.equal(slicePeriod(points, 'All').length, points.length);
    assert.equal(coversPeriod(points, '5Y'), true);
    assert.equal(coversPeriod(points.slice(-200), '1Y'), false);
    // 31 March minus one month is the end of February
    const march = weekdays('2026-01-01', '2026-03-31', () => 1).map(p => [p.time, p.value]);
    assert.equal(slicePeriod(march, '1M')[0][0], seconds('2026-02-27'));
});

test('sorting keeps missing values last in both directions', () => {
    const items = [{ v: null }, { v: 1 }, { v: 3 }, {}, { v: 2 }];
    assert.deepEqual(sortBy(items, 'v', false).map(i => i.v ?? null), [3, 2, 1, null, null]);
    assert.deepEqual(sortBy(items, 'v', true).map(i => i.v ?? null), [1, 2, 3, null, null]);
});

test('company names match across spellings', () => {
    assert.equal(companyKey('Reliance Industries Ltd.'), companyKey('RELIANCE INDUSTRIES LIMITED EQ'));
    assert.equal(companyKey('Mahindra & Mahindra Ltd'), companyKey('Mahindra and Mahindra Limited'));
    assert.notEqual(companyKey('Tata Steel Ltd'), companyKey('Tata Power Co Ltd'));
});

test('a search result for a different company is refused', async () => {
    responses.set(SCANNER, scanner(
        scannerRow('NSE:SRIKPRIND', 'Sri KPR Industries Ltd.'), scannerRow('NSE:KPRMILL', 'K.P.R. Mill Limited')));
    responses.set('https://symbol-search.tradingview.com', { symbols: [{ symbol: 'SRIKPRIND', exchange: 'NSE' }] });
    const market = createMarket(createCache());
    assert.equal((await market.findSecurity('KPR Mills Ltd')).symbol, 'KPRMILL');
    assert.equal(await market.findSecurity('KPR Industries Something'), null);
});

test('recently listed stocks have no return for years before they were listed', async () => {
    const young = { 'Perf.1M': 5, 'Perf.3M': 8, 'Perf.Y': -36, 'Perf.3Y': -37, 'Perf.5Y': -37 };
    responses.set(SCANNER, scanner(scannerRow('NSE:YOUNG', 'Young Company Ltd', young)));
    const stock = await createMarket(createCache()).findSecurity('YOUNG');
    assert.deepEqual([stock.return1m, stock.return1y, stock.return3y], [5, -36, null]);
});

const catalogItem = {
    scheme_code: '120828', fund_name: 'Quant Small Cap Fund', fund_house: 'Quant Mutual Fund', category: 'Equity',
    sub_category: 'Small Cap', groww_rating: 4, risk: 'Very High', nav: 300, aum: 100, expense_ratio: '0.92',
    return1y: 11.8, search_id: 'quant-small-cap'
};
const useFunds = (scheme) => {
    responses.set('https://groww.in/v1/api/search', { content: [catalogItem], total_results: 1 });
    responses.set('https://groww.in/v1/api/data', scheme);
    responses.set(SCANNER, scanner(scannerRow('NSE:HFCL', 'HFCL Limited', { 'Perf.Y': 20, 'Perf.3Y': 60, 'Perf.5Y': 90 })));
    const cache = createCache();
    return createFunds(cache, createMarket(cache));
};

test('fund details combine real data with returns for listed holdings', async () => {
    const funds = useFunds({
        scheme_code: '120828',
        holdings: [
            { company_name: 'HFCL Ltd', instrument_name: 'Equity', corpus_per: 4.9 },
            { company_name: 'HFCL Ltd', instrument_name: 'Futures', corpus_per: 1 }
        ]
    });
    const fund = await funds.getDetails('120828');
    assert.deepEqual([fund.rating, fund.risk, fund.expenseRatio, fund.return3y], [4, 'Very High', 0.92, null]);
    assert.equal(fund.holdings[0].symbol, 'HFCL');
    assert.equal(fund.holdings[0].return1y, 20);
    assert.deepEqual(Object.keys(fund.holdings[0]).includes('companyId'), false);
    assert.equal(fund.holdings[1].symbol, undefined);
    assert.deepEqual((await funds.search('small quant')).map(f => f.code), ['120828']);
});

test("another fund's portfolio is never shown", async () => {
    const fund = await useFunds({ scheme_code: '999', holdings: [{ company_name: 'Wrong' }] }).getDetails('120828');
    assert.deepEqual(fund.holdings, []);
    assert.equal(fund.holdingsUnavailable, true);
});

test('funds outside the list still work, and unknown codes are not found', async () => {
    const funds = useFunds({});
    responses.set('https://api.mfapi.in/mf/100033', {
        meta: { scheme_name: 'Old Fund - Regular', fund_house: 'ABC Mutual Fund', scheme_category: 'Equity Scheme - Mid Cap Fund' },
        data: [{ date: '23-12-2026', nav: '11.0' }, { date: '22-12-2026', nav: '10.0' }]
    });
    responses.set('https://api.mfapi.in/mf/1', { meta: {}, data: [] });
    const fund = await funds.getDetails('100033');
    assert.deepEqual([fund.category, fund.subCategory, fund.nav, fund.return1d, fund.rating], ['Equity', 'Mid Cap', 11, 10, null]);
    assert.equal(await funds.getDetails('1'), null);
    assert.equal(await funds.getDetails('../etc'), null);
});

test('IPOs come from the page, with details for the ones that have dates', async () => {
    const page = (pageProps) => `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps } })}</script>`;
    responses.set('https://groww.in/ipo/soon-ipo', page({
        ipoData: { minPrice: 100, maxPrice: 106, lotSize: 141, startDate: '2026-12-28', endDate: '2026-12-30' }
    }));
    responses.set('https://groww.in/ipo', page({
        openDataList: [],
        upcomingDataList: [
            { searchId: 'later-ipo', companyName: 'Later', bidStartTimestamp: null },
            { searchId: 'soon-ipo', companyName: 'Soon', bidStartTimestamp: Date.parse('2026-12-28T04:30:00Z') }
        ],
        closedDataList: [{ searchId: 'done-ipo', companyName: 'Done', isListed: true, listingPrice: 850, listingReturn: 3.79, overallSubscription: 0 }]
    }));
    const { value } = await createIpos(createCache()).getIpos();
    assert.deepEqual(value.upcoming.map(i => [i.name, i.openDate, i.closeDate ?? null, i.maxPrice ?? null]),
        [['Soon', '2026-12-28', '2026-12-30', 106], ['Later', null, null, null]]);
    assert.deepEqual([value.closed[0].listingGain, value.closed[0].subscription], [3.79, null]);
});

test('news has the company to open and the right time', () => {
    const story = (postId, publishedAt, data) => ({ postId, publishedAt, data });
    const news = parseNews([
        story('a', '2026-12-24T09:00:00', { title: 'Older', body: null, cta: [] }),
        story('b', '2026-12-24T18:05:05', {
            title: ' GST order ', body: 'First.\n\nSecond.\n\nSource: Someone',
            cta: [{ type: 'STOCK', ctaText: 'Interglobe Aviation', meta: { nseScriptCode: 'INDIGO' } }]
        }),
        story('c', '2026-12-24T18:00:00', { title: '' })
    ]);
    assert.deepEqual(news, [
        {
            id: 'b', title: 'GST order', summary: 'First.\n\nSecond.', company: 'Interglobe Aviation',
            symbol: 'INDIGO', publishedAt: '2026-12-24T12:35:05.000Z'
        },
        { id: 'a', title: 'Older', summary: null, company: null, symbol: null, publishedAt: '2026-12-24T03:30:00.000Z' }
    ]);
});

test('a broken Redis is left alone for a while and never breaks a request', async () => {
    let calls = 0;
    const broken = async () => { calls++; throw new Error('fetch failed'); };
    const cache = createCache({ get: broken, set: broken });
    for (const key of ['a', 'b', 'c']) {
        assert.equal((await cache.get(key, 1000, async () => key, { persist: true })).value, key);
    }
    assert.equal(calls, 1);
});

test('the cache shares requests, keeps old data when a source fails, and reports its age', async () => {
    const cache = createCache();
    let calls = 0;
    const load = async () => ++calls;
    const results = await Promise.all([1, 2, 3].map(() => cache.get('a', 1000, load)));
    assert.deepEqual([calls, ...results.map(r => r.value)], [1, 1, 1, 1]);

    const fail = async () => { throw new Error('down'); };
    const old = await cache.get('a', -1, fail);
    assert.deepEqual([old.value, old.fetchedAt], [1, results[0].fetchedAt]);
    await assert.rejects(cache.get('b', 1000, fail), /down/);
});

const close = (actual, expected, tolerance = 0.01) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not close to ${expected}`);

test('a price history that was not adjusted for a split is replaced', async () => {
    const chart = (prices) => ({ chart: { result: [{
        timestamp: prices.map((_, i) => i * DAY), indicators: { quote: [{ close: prices }] },
        events: { splits: { 1: { date: 2 * DAY, numerator: 4, denominator: 1 } } }
    }] } });
    responses.set('https://query1.finance.yahoo.com', chart([1200, 1240, 315, 320]));
    responses.set('https://groww.in/v1/api/charting_service', { candles: [[0, 0, 0, 0, 300], [DAY, 0, 0, 0, 310], [2 * DAY, 0, 0, 0, 315]] });
    const { prices, splits } = await createMarket(createCache()).getHistory({ ticker: 'NSE:X', symbol: 'X', exchange: 'NSE' });
    assert.deepEqual(prices.map(p => p.close), [300, 310, 315]);
    assert.deepEqual(splits, [{ time: 2 * DAY, ratio: 4 }]);
    assert.equal(hasFalseJump([{ close: 100 }, { close: 80 }, { close: 96 }]), false);
});

test('funds with the same name show their plan, and impossible costs are left out', async () => {
    const plan = (code, name, extra) => ({ ...catalogItem, scheme_code: code, fund_name: 'SBI Retirement Fund', scheme_name: name, ...extra });
    responses.set('https://groww.in/v1/api/search', { total_results: 3, content: [
        plan('1', 'SBI Retirement Fund Equity Plan Direct Growth'),
        plan('2', 'SBI Retirement Fund Debt Plan Direct Plan Growth', { index: true, expense_ratio: '4.24' }),
        plan('3', 'Other Fund Direct Growth', { fund_name: 'Other Fund', expense_ratio: null })
    ] });
    const cache = createCache();
    const { value } = await createFunds(cache, createMarket(cache)).getCatalog();
    assert.deepEqual(value.map(f => [f.name, f.expenseRatio]),
        [['SBI Retirement Fund Equity Plan', 0.92], ['SBI Retirement Fund Debt Plan', null], ['Other Fund', null]]);
});

test('fund page returns come from official prices, except where a merger cut the history', async () => {
    const funds = useFunds({ scheme_code: '120828', holdings: [] });
    const dated = (points) => points.map(({ time, value }) => {
        const [year, month, day] = new Date(time * 1000).toISOString().slice(0, 10).split('-');
        return { date: `${day}-${month}-${year}`, nav: String(value) };
    }).reverse();
    responses.set('https://api.mfapi.in/mf/120828', { meta: { scheme_name: 'x' }, data: dated(weekdays('2024-01-01', '2026-12-23', years => 100 * 1.13 ** years)) });
    const fund = await funds.getDetails('120828');
    close(fund.return1y, 13, 0.2); // The list says 11.8
    assert.equal(fund.navDate, '2026-12-23');

    const merged = useFunds({ scheme_code: '120828', holdings: [] });
    responses.set('https://api.mfapi.in/mf/120828', { meta: { scheme_name: 'x' }, data: dated(weekdays('2024-01-01', '2026-12-23', years => 100 * 1.5 ** years)) });
    assert.equal((await merged.getDetails('120828')).return1y, 11.8);
});

test('renamed companies are found through their ID, but only if the security number agrees', async () => {
    const company = (isin) => ({ header: { isin, nseScriptCode: 'ETERNAL' } });
    const find = async (isin) => {
        responses.set(SCANNER, scanner(scannerRow('NSE:ETERNAL', 'Eternal Limited', { isin: 'INE1' })));
        responses.set('https://groww.in/v1/api/stocks_data', company(isin));
        return createMarket(createCache()).findByCompanyId('zomato-ltd');
    };
    assert.equal((await find('INE1')).symbol, 'ETERNAL');
    assert.equal(await find('INE2'), null);
});

test('search puts exact symbols first and finds words in any order', async () => {
    responses.set(SCANNER, scanner(
        scannerRow('NSE:TCSPOWER', 'Tcs Power Ltd', { market_cap_basic: 9e12 }), scannerRow('NSE:TCS', 'Tata Consultancy Services Ltd', { market_cap_basic: 1e12 })));
    const { search } = createMarket(createCache());
    assert.deepEqual((await search('tcs')).stocks.map(s => s.symbol), ['TCS', 'TCSPOWER']);
    assert.deepEqual((await search('services tata')).stocks.map(s => s.symbol), ['TCS']);
});

test('overlap is the smaller share in each common company', () => {
    const share = (name, allocation, type = 'Equity') => ({ name, allocation, type });
    const { percent, commonCount, common } = findOverlap(
        [share('HDFC Bank Ltd', 8), share('Infosys Ltd', 5), share('TREPS', 10, 'Repo')],
        [share('HDFC Bank Limited', 3), share('Infosys Ltd', 6), share('TREPS', 10, 'Repo'), share('ITC Ltd', 2)]);
    assert.deepEqual([percent, commonCount, common[0].name], [8, 2, 'Infosys Ltd']);
});

test('calculators agree with the standard formulas', () => {
    // A SIP of 10,000 for 10 years at 12% a year, paid at the start of each month
    const r = 1.12 ** (1 / 12) - 1;
    const last = projectSip({ monthly: 10000, years: 10, rate: 12 }).at(-1);
    close(last.value, 10000 * (((1 + r) ** 120 - 1) / r) * (1 + r), 0.5);
    assert.equal(last.invested, 1200000);
    close(projectSip({ monthly: 0, initial: 100000, years: 10, rate: 12 }).at(-1).value, 100000 * 1.12 ** 10);
    assert.equal(projectSip({ monthly: 1000, years: 2, rate: 0, stepUp: 10 }).at(-1).invested, 12000 + 13200);

    const goal = { target: 5000000, years: 12, rate: 12, stepUp: 10, initial: 100000 };
    close(projectSip({ ...goal, monthly: monthlyForGoal(goal) }).at(-1).value, 5000000, 1);
    assert.equal(monthlyForGoal({ ...goal, initial: 5000000 }), 0);
    close(afterInflation(1.06 ** 5, 5, 6), 1, 1e-9);

    const forever = projectWithdrawals({ amount: 1000000, monthly: 1000, years: 10, rate: 10 });
    assert.equal(forever.lastsMonths, null);
    const short = projectWithdrawals({ amount: 100000, monthly: 10000, years: 5, rate: 0 });
    assert.deepEqual([short.lastsMonths, short.rows.at(-1).withdrawn, short.rows.at(-1).value], [10, 100000, 0]);
});

test('the time machine buys on real dates and needs enough history', () => {
    const history = weekdays('2020-01-01', '2026-12-23', () => 10).map(p => [p.time, p.value]);
    const sip = backtest({ history, amount: 1000, years: 3, mode: 'sip' });
    assert.deepEqual([sip.invested, Math.round(sip.current)], [36000, 36000]);
    const growing = weekdays('2020-01-01', '2026-12-23', years => 10 * 1.1 ** years).map(p => [p.time, p.value]);
    close(backtest({ history: growing, amount: 1000, years: 5, mode: 'once' }).current, 1000 * 1.1 ** 5, 3);
    assert.equal(backtest({ history, amount: 1000, years: 10, mode: 'sip' }), null);
});

test('falls, rolling returns and calendar returns', () => {
    const points = [100, 120, 90, 60, 80, 130].map((value, i) => [i * DAY, value]);
    assert.deepEqual(maxDrawdown(points), { percent: -50, from: DAY, to: 3 * DAY, recovered: 5 * DAY });
    assert.equal(maxDrawdown([[0, 1], [DAY, 2]]), null);

    const steady = weekdays('2018-01-01', '2026-12-23', years => 100 * 1.1 ** years).map(p => [p.time, p.value]);
    const summary = summarizeRolling(rollingReturns(steady, 3));
    close(summary.worst, 10, 0.1);
    close(summary.best, 10, 0.1);
    assert.equal(summary.positive, 100);

    const [newest, oldest] = [calendarReturns(steady)[0], calendarReturns(steady).at(-1)];
    assert.deepEqual([newest.year, oldest.year, oldest.total, oldest.months[0]], [2026, 2018, null, null]);
    close(calendarReturns(steady)[1].total, 10, 0.2);

    const [a, b] = compareFrom([steady, steady.slice(500)], 'All');
    assert.equal(a[0][0], b[0][0]); // Both start with the newer one
    assert.equal(a[0][1], 0);
});

test('map tiles fill the space in proportion', () => {
    const tiles = squarify([{ value: 6 }, { value: 3 }, { value: 1 }], 200, 100);
    for (const tile of tiles) close((tile.width * tile.height) / 20000, tile.value / 10, 1e-9);
    assert.ok(tiles.every(t => t.x >= 0 && t.y >= 0 && t.x + t.width <= 200.001 && t.y + t.height <= 100.001));
});

test('Keeps only the price histories used most recently', async () => {
    const cache = createCache();
    let loads = 0;
    const open = (key) => cache.get(key, 60 * 1000, async () => ++loads, { large: true });
    await open('first');
    await open('second');
    for (let i = 0; i < 148; i++) await open(`other${i}`);
    await open('first'); // Still there, and now the newest
    assert.equal(loads, 150);
    await open('one more'); // Pushes out the oldest, which is `second`
    await open('first');
    assert.equal(loads, 151);
    await open('second');
    assert.equal(loads, 152);
});

test('The sitemap lists what anyone can open, even when a source fails', async () => {
    const paths = await listPages({
        funds: { getCatalog: async () => ({ value: [{ code: '120828' }] }) },
        market: { getStocks: async () => ({ value: [{ symbol: 'M&M' }] }), getEtfs: async () => { throw new Error('Not reachable'); } },
        ipos: { getIpos: async () => ({ value: { ongoing: [{ id: 'a-ipo' }], upcoming: [], closed: [{ id: 'a-ipo' }] } }) }
    });
    assert.ok(paths.includes('/') && paths.includes('/fund/120828') && paths.includes('/stock/M%26M'));
    assert.equal(paths.filter(path => path === '/ipo/a-ipo').length, 1);
    assert.ok(!paths.some(path => /portfolio|watchlist|profile|payment/.test(path)));
    assert.match(toSitemap('https://example.com', ['/a?b&c']), /<loc>https:\/\/example\.com\/a\?b&amp;c<\/loc>/);
});

test('Index prices come from a second source when the first refuses', async () => {
    const adapter = http.defaults.adapter;
    const asked = { first: 0, second: 0 };
    http.defaults.adapter = async (config) => {
        if (config.url.includes('tradingview')) {
            asked.first++;
            throw Object.assign(new Error('Request failed with status code 403'), { isAxiosError: true, response: { status: 403 } });
        }
        asked.second++;
        const data = config.url.includes('/NSE/segment/CASH/NIFTYJR/') ? { value: 0, close: 0 } : { value: 110, close: 100 };
        return { data, status: 200, statusText: 'OK', headers: {}, config };
    };
    try {
        const market = createMarket(createCache());
        const { value } = await market.getIndices();
        assert.deepEqual(value[0], { ticker: 'NSE:NIFTY', symbol: 'NIFTY', exchange: 'NSE', name: 'NIFTY 50', price: 110, change: 10, changePercent: value[0].changePercent });
        assert.ok(Math.abs(value[0].changePercent - 10) < 1e-9);
        assert.equal(value.length, 9, 'without one it lacks and one without a price');
        assert.deepEqual(asked, { first: 1, second: 10 });
        const now = Date.now;
        try {
            Date.now = () => now() + 5 * 60 * 1000;
            await market.getIndices();
            assert.equal(asked.first, 1, 'the first one gets a rest');
            Date.now = () => now() + 11 * 60 * 1000;
            await market.getIndices();
            assert.equal(asked.first, 2, 'and is tried again later');
        } finally {
            Date.now = now;
        }
    } finally {
        http.defaults.adapter = adapter;
    }
});
