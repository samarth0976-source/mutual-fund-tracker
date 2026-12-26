import { useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { api } from '../services/api';
import { canNotify, getDevice, needsInstall, turnOff, turnOn } from '../utils/push';
import { toast } from '../utils/toast';
import { Alert, LoadError, Skeleton } from './ui';

const KINDS = [
    ['prices', 'My target or stop-loss is reached', 'For the price plans you saved'],
    ['ratings', 'Something I own or watch is rated Avoid', 'Shares, and funds that fall to the bottom three of their type'],
    ['ipos', 'An open IPO becomes "Apply"', 'While you can still apply']
];

const Switch = ({ label, hint, checked, disabled, onChange }) => (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-3">
        <span><span className="block text-sm font-medium text-text">{label}</span><span className="text-xs text-muted">{hint}</span></span>
        <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
        <span aria-hidden="true" className="relative h-6 w-11 flex-shrink-0 rounded-full bg-border transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-primary peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2" />
    </label>
);

/** Turns notifications on for this phone or browser */
const Device = () => {
    const [isOn, setIsOn] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    useEffect(() => {
        getDevice().then(device => setIsOn(Boolean(device)), () => setIsOn(false));
    }, []);

    if (needsInstall()) return <p className="rounded-xl bg-fill px-4 py-3 text-sm text-muted">To get notifications on an iPhone, open FundX in Safari, tap Share, then &quot;Add to Home Screen&quot;, and open it from there. Until then, alerts wait for you under the bell.</p>;
    if (!canNotify()) return <p className="rounded-xl bg-fill px-4 py-3 text-sm text-muted">This browser can&apos;t show notifications. Alerts wait for you under the bell.</p>;

    const run = async (action, message) => {
        setBusy(true);
        setError(null);
        try {
            await action();
            if (message) toast(message);
        } catch (err) {
            setError(err.message);
        }
        setIsOn(Boolean(await getDevice().catch(() => null)));
        setBusy(false);
    };
    return (
        <div>
            <div className="flex flex-wrap items-center gap-3">
                {isOn ? (
                    <>
                        <p className="mr-auto flex items-center gap-2 text-sm font-medium text-success"><BellRing className="h-4 w-4" /> On for this device</p>
                        <button onClick={() => run(() => api('/alerts/test', { method: 'POST' }), 'Test sent')} disabled={busy} className="button-quiet">Send a test</button>
                        <button onClick={() => run(turnOff, 'Notifications are off')} disabled={busy} className="button-quiet">Turn off</button>
                    </>
                ) : <button onClick={() => run(turnOn, 'Notifications are on')} disabled={busy || isOn === null} className="button-main"><BellRing className="h-4 w-4" /> {busy ? 'One moment...' : 'Notify me on this device'}</button>}
            </div>
            {error && <div className="mt-3"><Alert>{error}.</Alert></div>}
        </div>
    );
};

/** Which alerts someone gets, and where */
const AlertSettings = () => {
    const { data, error, loading, reload } = useApi('/alerts');
    const [changed, setChanged] = useState({});
    const [failure, setFailure] = useState(null);
    if (!data) return error && !loading ? <LoadError error={error} onRetry={reload} /> : <Skeleton className="h-40" />;

    const change = async (kind, value) => {
        setChanged({ ...changed, [kind]: value });
        setFailure(null);
        try {
            await api('/alerts/settings', { method: 'PUT', body: { [kind]: value } });
        } catch (err) {
            setChanged({ ...changed, [kind]: !value });
            setFailure(err.message);
        }
    };
    return (
        <div className="space-y-4">
            <Device />
            <div className="divide-y divide-border border-y border-border">
                {KINDS.map(([kind, label, hint]) => <Switch key={kind} label={label} hint={hint} checked={changed[kind] ?? data.settings[kind]} onChange={(value) => change(kind, value)} />)}
            </div>
            {failure && <Alert>{failure}</Alert>}
            <p className="text-xs leading-relaxed text-muted">We look at least twice a day, around 3 pm and 5 pm, and every 15 minutes while people use FundX. An alert can come hours after a price was reached, so don&apos;t rely on it in place of a stop-loss order at your broker.</p>
        </div>
    );
};

export default AlertSettings;
