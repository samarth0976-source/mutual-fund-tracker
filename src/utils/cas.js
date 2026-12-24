/*
 * Reads a Consolidated Account Statement (CAS) from CAMS or KFintech: every mutual fund
 * purchase and sale under one PAN. Works on the text and positions taken from the PDF.
 * The layout rules follow the open-source casparser project (MIT licence).
 */

/** `code` says what to tell the user: "summary", "demat", "unknown" or "empty" */
export class StatementError extends Error {
    constructor(code) {
        super(`Statement can't be read: ${code}`);
        this.code = code;
    }
}

const LINE_TOLERANCE = 2; // Points between the baselines of text on one line
const HEADER_HEIGHT = 15; // The column titles are spread over up to four lines
const COLUMN_WIDTH = 45; // How far left of its title's end a number can end
const BALANCE_TOLERANCE = 0.0051;

const DATE = /^(\d{1,2})[-\s]*([A-Za-z]{3})[-\s]*(\d{4})\b/;
const NUMBER = /^\(?-?[\d,]*\.?\d+\)?$/;
const FOLIO = /Folio\s+No\s*:\s*(\d+(?:\s*\/\s*\d+)?)/i;
const OPENING = /Opening\s+Unit\s+Balance\s*:?\s*([\d,.]+)/i;
const CLOSING = /Closing\s+Unit\s+Balance\s*:?\s*([\d,.]+)/i;
const FOOTER = /Closing\s+Unit\s+Balance|NAV\s+on\s+\d|(?:Valuation|Market\s+Value)\s+on\s+\d|Total\s+Cost\s+Value/i;
const PERIOD = /(\d{1,2}-[A-Za-z]{3}-\d{4})\s+To\s+(\d{1,2}-[A-Za-z]{3}-\d{4})/i;
const ISIN = /INF[0-9A-Z]{8}\d/;
const SCHEME_CODE = /^\s*(?=[A-Z0-9 ]{0,40}[A-Z])[A-Z0-9]+(?: [A-Z0-9]+)*-/i;
const REGISTRAR = /Registrar\s*:\s*[A-Z]+/gi;
const NAME_END = /\(\s*Advisor\s*:|[-\s]*ISIN\s*:|Registrar\s*:?|Nominee\s+\d|\bARN-?\d+\b|\bINA\d+\b|\((?:Demat|Non-Demat)/i;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "08-Jan-2020" -> "2020-01-08" */
const toDate = (text) => {
    const [, day, name, year] = text.match(DATE) || [];
    const month = MONTHS.indexOf(name?.toLowerCase()) + 1;
    return month ? `${year}-${String(month).padStart(2, '0')}-${day.padStart(2, '0')}` : null;
};

/** Numbers in brackets are negative */
const toNumber = (text) => {
    const value = Number(text.replace(/[(),-]/g, ''));
    return /^[(-]/.test(text) ? -value : value;
};

/** Groups the text on a page into lines of words, from top to bottom. */
const toLines = (items) => {
    const lines = [];
    for (const item of [...items].filter(i => i.text.trim()).sort((a, b) => b.y - a.y || a.x - b.x)) {
        const line = lines.at(-1);
        if (line && line.y - item.y <= LINE_TOLERANCE) line.items.push(item);
        else lines.push({ y: item.y, items: [item] });
    }
    return lines.map(({ y, items: parts }) => {
        const words = [];
        let previous = null;
        for (const part of parts.sort((a, b) => a.x - b.x)) {
            // Some statements print the same text twice to make it look bold
            if (previous && part.text === previous.text && part.x - previous.x < 1.5) continue;
            const letter = part.width / part.text.length;
            let glued = previous && part.x - (previous.x + previous.width) < Math.max(0.5, letter * 0.25) && !/\s$/.test(previous.text);
            for (const { 0: text, index } of part.text.matchAll(/\S+/g)) {
                const [start, end] = [part.x + index * letter, part.x + (index + text.length) * letter];
                if (glued && index === 0) Object.assign(words.at(-1), { text: words.at(-1).text + text, end });
                else words.push({ text, start, end });
                glued = false;
            }
            previous = part;
        }
        return { y, words, text: words.map(word => word.text).join(' ') };
    });
};

/** Finds the column titles on a page. Returns where each number column ends, and which lines the titles cover. */
const findColumns = (lines) => {
    for (let i = 0; i < lines.length; i++) {
        let last = i;
        while (last + 1 < lines.length && lines[i].y - lines[last + 1].y <= HEADER_HEIGHT) last++;
        const words = lines.slice(i, last + 1).flatMap(line => line.words);
        const find = (...names) => words.filter(word => names.includes(word.text)).map(word => word.end);
        const [amount, units, price, balance] = [find('Amount'), find('Units'), find('Price', 'NAV'), find('Balance')];
        if (!find('Date').length || !find('Transaction').length || !amount.length || !units.length || !balance.length) continue;
        return {
            first: i, last,
            ends: { amount: amount[0], units: units[0], ...(price.length && { price: price[0] }), balance: Math.max(...balance, ...find('Unit')) }
        };
    }
    return null;
};

/** Splits a dated line into its description and numbers. */
const readRow = (line, ends) => {
    const row = { date: toDate(line.text), description: '', amount: null, units: null, price: null, balance: null };
    // Take numbers from the right until the description starts
    const words = [...line.words];
    const numbers = [];
    while (words.length && NUMBER.test(words.at(-1).text) && numbers.length < 4) {
        const word = words.at(-1);
        const [column, distance] = Object.entries(ends)
            .map(([name, end]) => [name, end - word.end])
            .filter(([name, d]) => d > -8 && d < COLUMN_WIDTH && !numbers.some(n => n.column === name))
            .sort((a, b) => Math.abs(a[1]) - Math.abs(b[1]))[0] || [];
        if (distance === undefined) break;
        numbers.push({ column, value: toNumber(word.text) });
        words.pop();
    }
    for (const { column, value } of numbers) row[column] = value;
    row.description = words.map(word => word.text).join(' ').replace(DATE, '').trim();
    return row;
};

const readHeader = (lines, folio) => {
    const start = lines.findIndex(text => SCHEME_CODE.test(text) && !/^\s*ARN-/i.test(text));
    const all = lines.join(' ');
    if (start < 0 || !/Registrar/i.test(all)) return null;
    // The registrar's name can be printed in the middle of a long fund name
    const rest = lines.slice(start).join(' ').replace(REGISTRAR, '').replace(SCHEME_CODE, '');
    const cut = rest.search(NAME_END);
    return {
        folio,
        name: (cut > 0 ? rest.slice(0, cut) : rest).replace(/\((?:formerly|erstwhile).+?\)/gi, '').replace(/\s+/g, ' ').replace(/[\s-]+$/, '').trim(),
        // The code can be broken over two lines, with the registrar's name in between
        isin: all.match(ISIN)?.[0] || all.replace(REGISTRAR, '').replace(/\s/g, '').match(ISIN)?.[0] || null,
        opening: 0, closing: null, rows: []
    };
};

/** Uses the printed balance after each row to correct signs, and to notice missing rows. */
const checkBalances = (scheme) => {
    let balance = scheme.opening;
    let complete = true;
    for (const row of scheme.rows) {
        if (row.units === null) continue;
        if (row.balance === null) {
            balance += row.units;
            continue;
        }
        const agrees = (units) => Math.abs(balance + units - row.balance) <= BALANCE_TOLERANCE;
        if (!agrees(row.units) && agrees(-row.units)) {
            row.units = -row.units;
            if (row.amount !== null) row.amount = -row.amount;
        } else if (!agrees(row.units)) complete = false;
        balance = row.balance;
    }
    return complete && scheme.closing !== null && Math.abs(balance - scheme.closing) <= BALANCE_TOLERANCE;
};

/** Takes what the parser needs from pdf.js. Watermarks are printed at an angle, so they are left out. */
export const toItems = ({ items }) => items
    .filter(item => item.str && !item.transform[1])
    .map(({ str, transform, width }) => ({ text: str, x: transform[4], y: transform[5], width }));

/**
 * `pages` is one list per page of { text, x, y, width }, with y growing upwards as in PDFs.
 * Returns { from, to, schemes }, where each scheme has `complete: false` if its rows
 * don't add up to the balances printed in the statement.
 */
export const parseStatement = (pages) => {
    const pageLines = pages.map(toLines);
    const opening = pageLines.slice(0, 2).flat().map(line => line.text).join('\n');
    if (!opening.trim()) throw new StatementError('empty');
    if (/NSDL Consolidated Account|About NSDL|Central Depository Services/i.test(opening)) throw new StatementError('demat');
    if (/Consolidated\s+Account\s+Summary/i.test(opening)) throw new StatementError('summary');

    const [, from, to] = pageLines.flat().map(line => line.text.match(PERIOD)).find(Boolean) || [];
    const schemes = [];
    let [folio, scheme, header, ends] = [null, null, null, null];

    for (const lines of pageLines) {
        const columns = findColumns(lines);
        ends = columns?.ends || ends; // Later pages can leave the titles out

        for (const [i, line] of lines.entries()) {
            if (columns && i >= columns.first && i <= columns.last) continue;
            const isDated = DATE.test(line.text);

            const folioMatch = !isDated && line.text.match(FOLIO);
            if (folioMatch) {
                folio = folioMatch[1].replace(/\s/g, '');
                [scheme, header] = [null, []];
                continue;
            }
            const openingMatch = line.text.match(OPENING);
            if (openingMatch) {
                if (header) {
                    scheme = readHeader(header, folio);
                    if (scheme) schemes.push(scheme);
                    header = null;
                }
                if (scheme) scheme.opening = toNumber(openingMatch[1]);
                continue;
            }
            if (scheme && FOOTER.test(line.text)) {
                const closingMatch = line.text.match(CLOSING);
                if (closingMatch) {
                    scheme.closing = toNumber(closingMatch[1]);
                    header = []; // What follows describes the next fund
                }
                continue;
            }
            if (header) header.push(line.text);
            else if (scheme && ends && isDated) {
                const row = readRow(line, ends);
                if (row.date && (row.units !== null || row.amount !== null)) scheme.rows.push(row);
            }
        }
    }

    if (!schemes.length || !from) throw new StatementError('unknown');
    return {
        from: toDate(from),
        to: toDate(to),
        schemes: schemes.map(item => ({ ...item, complete: checkBalances(item) }))
    };
};

const REINVESTED = /reinvest/i;
const DIVIDEND = /div\.|dividend|idcw/i;
const FREE_UNITS = /bonus|segregat/i;
const round = (value, digits) => Number(value.toFixed(digits));

/**
 * Turns a fund's rows into portfolio entries: { kind, date, units, price, amount }.
 * A null price means the statement doesn't say what was paid, so that day's price is used.
 */
export const toEntries = (scheme) => {
    const entries = [];
    for (const { date, description, amount, units, price } of scheme.rows) {
        if (units === null || units === 0) {
            const last = entries.at(-1);
            // Stamp duty is part of what was paid for the purchase just before it
            if (/stamp/i.test(description) && last?.kind === 'buy' && last.date === date && last.price) {
                last.price = round((last.price * last.units + Math.abs(amount)) / last.units, 6);
            } else if (DIVIDEND.test(description) && !REINVESTED.test(description) && !/tds|tax/i.test(description) && amount > 0) {
                entries.push({ kind: 'payout', date, amount });
            }
            continue;
        }
        const size = Math.abs(units);
        // Reinvested dividends and bonus units add to the holding, but no new money went in
        const isFree = units > 0 && ((DIVIDEND.test(description) && REINVESTED.test(description)) || FREE_UNITS.test(description));
        const paid = amount !== null && amount !== 0 ? round(Math.abs(amount) / size, 6) : price;
        entries.push({ kind: units > 0 ? 'buy' : 'sell', date, units: size, price: isFree ? 0 : paid });
    }
    return entries;
};
