// Reading a statement. The PDF is made up: an invented person, but real fund codes and prices.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { parseStatement, toEntries, toItems } from '../src/utils/cas.js';

const LINE = 10;

// A page from lines of [x, text] or [right edge, text, 'right'], in the column layout of CAMS
const page = (lines) => lines.flatMap((line, i) => line.map(([x, text, align]) => {
    const width = text.length * 4;
    return { text, x: align ? x - width : x, y: 800 - i * LINE, width };
}));
const [AMOUNT, UNITS, PRICE, BALANCE] = [350, 415, 480, 545];
const right = (x, text) => [x, text, 'right'];
const row = (date, text, ...numbers) => [[30, date], [95, text], ...numbers.flatMap((n, i) => (n ? [right([AMOUNT, UNITS, PRICE, BALANCE][i], n)] : []))];

const TITLE = [
    [[200, 'Consolidated Account Statement']], [[230, '01-Jan-2020 To 31-Dec-2024']],
    [[30, 'Date'], [95, 'Transaction'], right(AMOUNT, 'Amount'), right(UNITS, 'Units'), right(PRICE, 'Price'), right(BALANCE, 'Unit')],
    [right(AMOUNT, '(INR)'), right(PRICE, '(INR)'), right(BALANCE, 'Balance')]
];
const fund = (rows, closing, { opening = '0.000', isin = 'INF879O01027' } = {}) => [
    [[30, 'Folio No: 123 / 45'], [300, 'PAN: ABCDE1234F'], [430, 'KYC: OK PAN: OK']],
    [[30, `AB1-Some Fund - Direct Growth (Non-Demat) - ISIN: ${isin}(Advisor: DIRECT)`], [480, 'Registrar : CAMS']],
    [[95, `Opening Unit Balance: ${opening}`]], ...rows,
    [[30, `Closing Unit Balance: ${closing}`], [200, 'NAV on 31-Dec-2024: INR 20.00']]
];
const parse = (...funds) => parseStatement([page([...TITLE, ...funds.flat()])]).schemes;

test('reads a whole protected PDF, and every row agrees with the printed balances', async () => {
    const data = new Uint8Array(await fs.readFile(new URL('./fixtures/statement.pdf', import.meta.url)));
    const pdf = await pdfjs.getDocument({ data, password: 'Test@123', verbosity: 0 }).promise;
    const pages = [];
    for (let i = 1; i <= pdf.numPages; i++) pages.push(toItems(await (await pdf.getPage(i)).getTextContent()));
    const { from, to, schemes } = parseStatement(pages);

    assert.deepEqual([from, to, pdf.numPages > 1], ['2010-01-01', '2026-12-23', true]);
    assert.deepEqual(schemes.map(s => [s.folio, s.isin, s.rows.length, s.closing, s.complete]), [
        ['12345678/90', 'INF879O01027', 107, 7050.084, true],
        ['9988776', 'INF179K01XQ0', 7, 0, true], // Its code is broken over two lines
        ['9988777', 'INF179K01XQ0', 2, schemes[2].closing, true],
        ['1012345678', 'INF209K01165', 1, schemes[3].closing, true]
    ]);
    assert.equal(schemes[0].name, 'Parag Parikh Flexi Cap Fund - Direct Plan Growth');

    const entries = toEntries(schemes[0]);
    assert.deepEqual([entries.filter(e => e.kind === 'buy').length, entries.filter(e => e.kind === 'sell').length], [60, 1]);
    // Stamp duty included, 60 payments of 5,000
    assert.ok(Math.abs(entries.filter(e => e.kind === 'buy').reduce((sum, e) => sum + e.units * e.price, 0) - 300000) < 0.1);
});

test('numbers at the end of a description are not mistaken for amounts', () => {
    const [scheme] = parse(fund([row('05-Jan-2020', 'SIP Instalment No 12', '1,00,000.00', '5,000.000', '20.0000', '5,000.000')], '5,000.000'));
    assert.deepEqual(scheme.rows[0], { date: '2020-01-05', description: 'SIP Instalment No 12', amount: 100000, units: 5000, price: 20, balance: 5000 });
});

test('sales and corrections get the right sign from the balance', () => {
    const [scheme] = parse(fund([
        row('05-Jan-2020', 'Purchase', '1,000.00', '100.000', '10.0000', '100.000'),
        row('05-Feb-2020', 'Redemption', '(480.00)', '(40.000)', '12.0000', '60.000'),
        row('05-Mar-2020', 'Units Extinguished-Reversed', '(240.00)', '(20.000)', '12.0000', '80.000')
    ], '80.000'));
    assert.deepEqual([scheme.complete, scheme.rows.map(r => r.units)], [true, [100, -40, 20]]);
    assert.deepEqual(toEntries(scheme).map(e => [e.kind, e.units, e.price]), [['buy', 100, 10], ['sell', 40, 12], ['buy', 20, 12]]);
});

test('a missing row is noticed', () => {
    const first = row('05-Jan-2020', 'Purchase', '1,000.00', '100.000', '10.0000', '100.000');
    assert.equal(parse(fund([first, row('05-Mar-2020', 'Purchase', '100.00', '10.000', '10.0000', '160.000')], '160.000'))[0].complete, false);
    assert.equal(parse(fund([first], '150.000'))[0].complete, false);
});

test('dividends, bonus units and transfers become the right entries', () => {
    const [scheme] = parse(fund([
        row('05-Jan-2020', 'IDCW Reinvested @ Rs. 1.20 per unit', '100.00', '10.000', '10.0000', '60.000'),
        row('05-Feb-2020', 'IDCW Paid @ Rs. 1.00 per unit', '60.00'),
        row('05-Feb-2020', '*** TDS on IDCW ***', '6.00'),
        row('05-Mar-2020', 'Bonus Units', '', '5.000', '', '65.000'),
        row('05-Apr-2020', 'Transmission In', '', '35.000', '', '100.000'),
        row('05-May-2020', '***Registration of Nominee***')
    ], '100.000', { opening: '50.000' }));
    assert.deepEqual([scheme.complete, scheme.opening], [true, 50]);
    assert.deepEqual(toEntries(scheme), [
        { kind: 'buy', date: '2020-01-05', units: 10, price: 0 },
        { kind: 'payout', date: '2020-02-05', amount: 60 },
        { kind: 'buy', date: '2020-03-05', units: 5, price: 0 },
        { kind: 'buy', date: '2020-04-05', units: 35, price: null }
    ]);
});

test('other documents are refused with the reason', () => {
    const code = (lines) => {
        try {
            parseStatement([page(lines)]);
            return null;
        } catch (error) {
            return error.code;
        }
    };
    assert.deepEqual([
        code([[[30, 'Consolidated Account Summary']]]), code([[[30, 'NSDL Consolidated Account Statement']]]),
        code([[[30, 'Electricity bill']]]), code([])
    ], ['summary', 'demat', 'unknown', 'empty']);
});
