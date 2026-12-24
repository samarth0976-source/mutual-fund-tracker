import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { api } from '../services/api';
import { formatDate, formatNumber, formatPrice } from '../utils/format';
import { todayInIndia } from '../utils/ipo';
import Field from './Field';
import SecurityPicker from './SecurityPicker';
import { Alert, Avatar, Modal, Tabs } from './ui';

const KINDS = {
    mf: [['sip', 'Monthly SIP'], ['buy', 'One-time'], ['sell', 'Sold']],
    stock: [['buy', 'Bought'], ['sell', 'Sold']],
    etf: [['buy', 'Bought'], ['sell', 'Sold']]
};

/** The price on a day, or the next day that has one */
const priceOn = (history, date) => {
    const time = Date.parse(`${date}T00:00:00Z`) / 1000;
    return history?.find(([t]) => t >= time) || history?.at(-1);
};

const EntryForm = ({ item, onBack, onSaved }) => {
    const [kind, setKind] = useState(KINDS[item.type][0][0]);
    const [form, setForm] = useState({ date: '', endDate: '', amount: '', units: '', price: '' });
    const [error, setError] = useState(null);
    const [saving, setSaving] = useState(false);
    const isFund = item.type === 'mf';
    const fund = useApi(isFund ? `/funds/${item.itemId}/history` : null);
    const security = useApi(isFund ? null : `/market/security?name=${encodeURIComponent(item.itemId)}`);
    const history = isFund ? fund.data?.history : security.data?.security.history;

    const field = (name) => ({ value: form[name], onChange: (e) => setForm({ ...form, [name]: e.target.value }) });
    const found = form.date ? priceOn(history, form.date) : null;
    const byUnits = isFund && kind === 'sell';
    const enteredUnits = Number(form.units);

    const submit = async (event) => {
        event.preventDefault();
        setSaving(true);
        setError(null);
        const body = { type: item.type, itemId: item.itemId, kind, date: form.date };
        if (kind === 'sip') Object.assign(body, { amount: Number(form.amount), endDate: form.endDate || null });
        else if (isFund) Object.assign(body, byUnits ? { units: enteredUnits } : { amount: Number(form.amount) });
        else Object.assign(body, { units: enteredUnits, price: Number(form.price) });
        try {
            await api('/portfolio/entries', { method: 'POST', body });
            onSaved(item);
        } catch (err) {
            setError(err.message);
            setSaving(false);
        }
    };

    return (
        <form onSubmit={submit} className="space-y-4">
            <div className="flex items-center gap-3">
                <button type="button" onClick={onBack} aria-label="Choose another" className="icon-button -ml-2"><ArrowLeft className="h-5 w-5" /></button>
                <Avatar name={item.name} />
                <div className="min-w-0"><p className="truncate font-medium text-text">{item.name}</p><p className="text-xs text-muted">{item.detail}</p></div>
            </div>
            <Tabs label="What happened" value={kind} onChange={(value) => { setKind(value); setError(null); }} options={KINDS[item.type].map(([value, label]) => ({ value, label }))} />
            {error && <Alert>{error}</Alert>}

            {kind === 'sip' ? (
                <>
                    <Field label="Amount every month (₹)" type="number" inputMode="decimal" min="1" step="any" {...field('amount')} />
                    <div className="grid grid-cols-2 gap-4">
                        <Field label="First payment" type="date" max={todayInIndia()} {...field('date')} />
                        <Field label="Last payment" type="date" min={form.date} required={false} {...field('endDate')} hint="Empty if it's running" />
                    </div>
                    <p className="text-xs text-muted">Each month's units are worked out from that day's price, and new payments are added by themselves.</p>
                </>
            ) : (
                <>
                    <Field label={kind === 'sell' ? 'Date sold' : 'Date bought'} type="date" max={todayInIndia()} {...field('date')} />
                    {isFund && !byUnits && <Field label="Amount (₹)" type="number" inputMode="decimal" min="1" step="any" {...field('amount')} />}
                    {(byUnits || !isFund) && (
                        <div className={isFund ? '' : 'grid grid-cols-2 gap-4'}>
                            <Field label={isFund ? 'Units' : 'Shares'} type="number" inputMode="decimal" min="0.0001" step="any" {...field('units')} />
                            {!isFund && <Field label="Price a share (₹)" type="number" inputMode="decimal" min="0.0001" step="any" {...field('price')} />}
                        </div>
                    )}
                    {isFund && found && <p className="text-xs text-muted">Price on {formatDate(found[0] * 1000)}: {formatPrice(found[1])}{Number(form.amount) > 0 && !byUnits && `, so ${formatNumber(Number(form.amount) / found[1], 3)} units`}</p>}
                    {!isFund && found && (
                        <button type="button" onClick={() => setForm({ ...form, price: String(found[1]) })} className="link text-left text-xs">Use the closing price that day, {formatPrice(found[1])}</button>
                    )}
                    {!isFund && <p className="text-xs text-muted">Enter what you actually paid. Later splits and bonus shares are added for you where they are known.</p>}
                </>
            )}
            <button type="submit" disabled={saving} className="button-main w-full !py-3">{saving ? 'Saving...' : 'Save'}</button>
        </form>
    );
};

/** Adds a SIP, purchase or sale. `initial` skips the search. */
const AddEntryDialog = ({ initial = null, onClose, onSaved }) => {
    const [item, setItem] = useState(initial);
    return (
        <Modal title="Add an investment" onClose={onClose}>
            {item ? <EntryForm key={item.itemId} item={item} onBack={() => setItem(null)} onSaved={onSaved} />
                : <SecurityPicker autoFocus onPick={setItem} placeholder="Fund, share or ETF" />}
        </Modal>
    );
};

export default AddEntryDialog;
