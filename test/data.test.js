// Market data code, run against saved examples of what each source sends. No network needed.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createCache } from '../lib/cache.js';
import { createFunds } from '../lib/funds.js';
import { http } from '../lib/http.js';
import { createIpos } from '../lib/ipo.js';
import { companyKey, createMarket } from '../lib/market.js';
import { parseNews } from '../lib/news.js';
import { calculateReturns } from '../lib/returns.js';
import { changePercent, coversPeriod, slicePeriod } from '../src/utils/history.js';
import { sortBy } from '../src/utils/sort.js';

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
