import { useId, useState } from 'react';
import { AlertTriangle, Check, ExternalLink, FileText, Lock, Upload } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../services/api';
import { toEntries } from '../utils/cas';
import { formatDate, formatNumber, formatUnits } from '../utils/format';
import Field from './Field';
import SecurityPicker from './SecurityPicker';
import { Alert, Avatar, Modal } from './ui';

const CAMS_URL = 'https://www.camsonline.com/Investors/Statements/Consolidated-Account-Statement';
const MAX_FILE_SIZE = 20 * 1024 * 1024;

const STEPS = [
    <>Open the <a key="link" href={CAMS_URL} target="_blank" rel="noopener noreferrer" className="link inline-flex items-center gap-1">CAMS statement page <ExternalLink className="h-3 w-3" /></a>. It covers KFintech funds too.</>,
    <>Choose <strong>Detailed</strong>, the longest period you can, and <strong>with zero balance folios</strong>.</>,
    <>Enter the email your funds use and make up a password. The PDF comes by email.</>
];

/** A code for a folio and fund that says nothing about the folio, to recognise it in the next statement */
const toSource = async (text) => {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(hash)].slice(0, 16).map(byte => byte.toString(16).padStart(2, '0')).join('');
};

const plural = (count, word) => `${formatNumber(count, 0)} ${word}${count === 1 ? '' : 's'}`;

const ChooseFile = ({ onRead }) => {
    const id = useId();
    const [file, setFile] = useState(null);
    const [password, setPassword] = useState('');
    const [dragging, setDragging] = useState(false);
    const [error, setError] = useState(null);
    const [reading, setReading] = useState(false);

    const choose = (next) => {
        setError(null);
        if (!next) return;
        if (next.type !== 'application/pdf' && !/\.pdf$/i.test(next.name)) return setError('Please choose a PDF file.');
        if (next.size > MAX_FILE_SIZE) return setError('This file is too large to be a statement.');
        setFile(next);
    };

    const submit = async (event) => {
        event.preventDefault();
        setReading(true);
        setError(null);
        try {
            // Loaded only now, because reading PDFs needs a lot of code
            const { readStatement } = await import('../services/statement').catch(() => { throw new Error('The PDF reader could not load. Check your connection and try again.'); });
            await onRead(await readStatement(file, password));
        } catch (err) {
            setError(err.message);
            setReading(false);
        }
    };

    return (
        <form onSubmit={submit} className="space-y-5">
            <ol className="space-y-2.5">
                {STEPS.map((step, i) => (
                    <li key={i} className="flex gap-3 text-sm text-muted"><span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-fill text-xs font-semibold text-text">{i + 1}</span><span>{step}</span></li>
                ))}
            </ol>
            {error && <Alert>{error}</Alert>}
            <label htmlFor={id} onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
                onDrop={(e) => { e.preventDefault(); setDragging(false); choose(e.dataTransfer.files[0]); }}
                className={`flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-4 py-7 text-center transition-colors focus-within:border-primary ${dragging ? 'border-primary bg-primary/10' : 'border-border hover:border-muted/60'}`}>
                {file ? <FileText className="h-6 w-6 text-primary" /> : <Upload className="h-6 w-6 text-muted" />}
                <span className="max-w-full truncate text-sm font-medium text-text">{file ? file.name : 'Choose your statement PDF'}</span>
                <span className="text-xs text-muted">{file ? 'Click to choose another' : 'or drop it here'}</span>
                <input id={id} type="file" accept="application/pdf,.pdf" aria-label="Statement PDF" onChange={(e) => choose(e.target.files[0])} className="sr-only" />
            </label>
            <Field label="Statement password" type="password" autoComplete="off" required={false} value={password} onChange={(e) => setPassword(e.target.value)} />
            <p className="flex gap-2.5 rounded-xl bg-fill px-4 py-3 text-xs leading-relaxed text-muted"><Lock className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />The statement is read on this device. The file, its password, your PAN and address are never sent to us. Only the funds, dates, units and prices are saved.</p>
            <button type="submit" disabled={!file || reading} className="button-main w-full !py-3">{reading ? 'Reading...' : 'Read statement'}</button>
        </form>
    );
};

const describe = ({ entries }) => {
    const count = (kind) => entries.filter(entry => entry.kind === kind).length;
    return [[count('buy'), 'purchase'], [count('sell'), 'sale'], [count('payout'), 'dividend']].filter(([n]) => n).map(([n, word]) => plural(n, word)).join(', ') || 'No transactions in this period';
};

const SchemeRow = ({ scheme, onChange }) => {
    const [picking, setPicking] = useState(false);
    const units = scheme.closing ?? 0;
    return (
        <li className="py-3">
            <div className="flex items-start gap-3">
                <Avatar name={scheme.fund?.name || scheme.name} className="h-9 w-9 text-xs" />
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-text">{scheme.fund?.name || scheme.name}</p>
                    <p className="text-xs text-muted">{describe(scheme)} • {units ? `${formatUnits(units)} units now` : 'Sold'}</p>
                    {!scheme.fund && <p className="mt-1 text-xs text-warning">We don't recognise this fund. {picking ? '' : <button type="button" onClick={() => setPicking(true)} className="link">Choose it yourself</button>}</p>}
                    {scheme.fund && !scheme.complete && <p className="mt-1 flex gap-1.5 text-xs text-warning"><AlertTriangle className="mt-0.5 h-3 w-3 flex-shrink-0" />Some rows don't add up to the statement's own balance. Please check this fund after importing.</p>}
                </div>
                {scheme.fund && <input type="checkbox" checked={scheme.included} onChange={(e) => onChange({ included: e.target.checked })} aria-label={`Import ${scheme.fund.name}`} className="mt-1 h-4 w-4 cursor-pointer accent-primary" />}
            </div>
            {picking && !scheme.fund && (
                <div className="mt-3"><SecurityPicker autoFocus types={['mf']} label="Find the fund" placeholder="Search by fund name" onPick={({ itemId, name }) => { setPicking(false); onChange({ fund: { code: itemId, name }, included: true }); }} /></div>
            )}
        </li>
    );
};

const Review = ({ statement, manualCodes, onBack, onImport }) => {
    const [schemes, setSchemes] = useState(statement.schemes);
    const [replaceManual, setReplaceManual] = useState(true);
    const [error, setError] = useState(null);
    const [saving, setSaving] = useState(false);

    const chosen = schemes.filter(scheme => scheme.fund && scheme.included);
    const manual = new Set(chosen.map(scheme => scheme.fund.code).filter(code => manualCodes.has(code))).size;
    const startsLate = chosen.some(scheme => scheme.opening > 0);

    const submit = async () => {
        setSaving(true);
        setError(null);
        try {
            await onImport(chosen, manual > 0 && replaceManual);
        } catch (err) {
            setError(err.message);
            setSaving(false);
        }
    };

    return (
        <div className="space-y-4">
            <p className="text-sm text-muted">{plural(schemes.length, 'fund')} from {formatDate(statement.from)} to {formatDate(statement.to)}. Untick anything you don't want.</p>
            {startsLate && (
                <p className="flex gap-2.5 rounded-xl bg-warning/10 px-4 py-3 text-sm text-text"><AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-warning" />
                    <span>You already owned some of these when the statement starts. Their cost is estimated from the price on {formatDate(statement.from)}. For exact returns, also import your earlier statements, in any order.</span></p>
            )}
            <ul className="max-h-[38vh] divide-y divide-border overflow-y-auto border-y border-border pr-1">
                {schemes.map((scheme, i) => <SchemeRow key={scheme.source} scheme={scheme} onChange={(change) => setSchemes(schemes.map((s, k) => (k === i ? { ...s, ...change } : s)))} />)}
            </ul>
            {manual > 0 && (
                <fieldset className="rounded-xl border border-border p-4 text-sm">
                    <legend className="px-1 font-medium text-text">You already typed in {manual === 1 ? 'one' : manual} of these funds</legend>
                    {[[true, 'Replace what I typed with the statement'], [false, 'Keep both, which counts them twice if they are the same']].map(([value, label]) => (
                        <label key={label} className="flex cursor-pointer items-center gap-2.5 py-1 text-muted"><input type="radio" name="manual" checked={replaceManual === value} onChange={() => setReplaceManual(value)} className="accent-primary" /> {label}</label>
                    ))}
                </fieldset>
            )}
            {error && <Alert>{error}</Alert>}
            <div className="flex gap-3">
                <button type="button" onClick={onBack} disabled={saving} className="button-quiet flex-1">Back</button>
                <button type="button" onClick={submit} disabled={saving || !chosen.length} className="button-main flex-1"><Check className="h-4 w-4" /> {saving ? 'Saving...' : `Import ${plural(chosen.length, 'fund')}`}</button>
            </div>
        </div>
    );
};

/** Imports purchases and sales from a CAMS or KFintech statement. `entries` are the ones already saved. */
const ImportDialog = ({ entries, onClose, onDone }) => {
    const { user } = useAuth();
    const [statement, setStatement] = useState(null);
    const manualCodes = new Set(entries.filter(entry => entry.type === 'mf' && !entry.imported).map(entry => entry.itemId));

    const prepare = async ({ from, to, schemes }) => {
        const used = schemes.filter(scheme => scheme.rows.length || scheme.opening);
        const isins = [...new Set(used.map(scheme => scheme.isin).filter(Boolean))];
        const { funds } = await api('/portfolio/import/match', { method: 'POST', body: { isins } });
        const seen = new Map();
        const prepared = await Promise.all(used.map(({ folio, isin, name, ...scheme }) => {
            const key = `${folio}|${isin || name}`;
            const repeat = seen.get(key) || 0;
            seen.set(key, repeat + 1);
            return toSource(`${user.id}|${key}|${repeat || ''}`).then(source => ({
                name, source, opening: scheme.opening, closing: scheme.closing, complete: scheme.complete,
                entries: toEntries(scheme), fund: funds[isin] || null, included: Boolean(funds[isin])
            }));
        }));
        if (!prepared.length) throw new Error('This statement has no transactions in it. Please ask for a longer period.');
        setStatement({ from, to, schemes: prepared });
    };

    const save = async (chosen, replaceManual) => {
        await api('/portfolio/import', {
            method: 'POST',
            body: {
                from: statement.from, to: statement.to, replaceManual,
                schemes: chosen.map(({ fund, source, opening, entries: rows }) => ({ code: fund.code, source, opening, entries: rows }))
            }
        });
        onDone(chosen.length);
    };

    return (
        <Modal title={statement ? 'Check what we found' : 'Import your mutual funds'} onClose={onClose} className="sm:max-w-lg">
            {statement
                ? <Review statement={statement} manualCodes={manualCodes} onBack={() => setStatement(null)} onImport={save} />
                : <ChooseFile onRead={prepare} />}
        </Modal>
    );
};

export default ImportDialog;
