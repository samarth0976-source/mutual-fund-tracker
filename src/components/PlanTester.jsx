import { useMemo, useState } from 'react';
import { Target } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useApi } from '../hooks/useApi';
import { api } from '../services/api';
import { formatNumber, formatPrice } from '../utils/format';
import { testPlan, usualMove } from '../utils/odds';
import { toast } from '../utils/toast';
import SignInLink from './SignInLink';
import { Alert, LoadError, Return, Skeleton, Slider } from './ui';

const MONTH = 21; // Trading days
const clamp = (value, min, max) => Math.min(max, Math.max(min, Math.round(value)));

const Outcome = ({ label, share, color, hint }) => (
    <div>
        <p className="flex items-center gap-2 text-sm text-muted"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: color }} />{label}</p>
        <p className="mt-0.5 text-2xl font-semibold tracking-tight">{formatNumber(share, 0)}%</p>
        <p className="text-xs text-muted">{hint}</p>
    </div>
);

const Tester = ({ symbol, price, candles, onSaved }) => {
    const { user } = useAuth();
    const [week, month] = useMemo(() => [usualMove(candles, 5), usualMove(candles, MONTH)], [candles]);
    // Starting points only: twice and once what this share ordinarily moves in a month
    const [target, setTarget] = useState(() => clamp(month * 2, 3, 60));
    const [stop, setStop] = useState(() => clamp(month, 2, 40));
    const [days, setDays] = useState(60);
    const [error, setError] = useState(null);
    const [saving, setSaving] = useState(false);
    const result = useMemo(() => testPlan(candles, { target, stop, days }), [candles, target, stop, days]);
    const [high, low] = [price * (1 + target / 100), price * (1 - stop / 100)];

    const save = async () => {
        setSaving(true);
        setError(null);
        try {
            const round = (value) => Math.round(value * 100) / 100;
            await api('/plans', { method: 'POST', body: { symbol, price, target: round(high), stop: round(low) } });
            toast('Plan saved');
            onSaved?.();
        } catch (err) {
            setError(err.message);
        }
        setSaving(false);
    };

    return (
        <div className="grid gap-6 lg:grid-cols-[320px_1fr] lg:gap-10">
            <div className="space-y-5">
                <Slider label={`Target, ${formatPrice(high)}`} suffix="%" prefix="+" value={target} onChange={(value) => setTarget(Math.round(value))} min={1} max={100} />
                <Slider label={`Stop-loss, ${formatPrice(low)}`} suffix="%" prefix="−" value={stop} onChange={(value) => setStop(Math.round(value))} min={1} max={50} />
                <Slider label="Give it" suffix=" trading days" value={days} onChange={(value) => setDays(Math.round(value))} min={5} max={250} step={5} />
                <p className="text-xs leading-relaxed text-muted">In an ordinary week this moves {formatNumber(week, 1)}% either way, and {formatNumber(month, 1)}% in a month. A stop-loss closer than that is often reached by chance.</p>
            </div>
            {result ? (
                <div className="flex flex-col justify-between gap-5" aria-live="polite">
                    <div>
                        <p className="mb-3 text-sm text-muted">If you had done this on every one of the last {formatNumber(result.tries, 0)} trading days</p>
                        <div className="flex h-9 gap-0.5 overflow-hidden rounded-lg">
                            {[['target', 'var(--success)'], ['neither', 'var(--border)'], ['stop', 'var(--danger)']].map(([key, color]) => result[key] > 0 && <span key={key} className="transition-[width] duration-300" style={{ width: `${result[key]}%`, background: color }} />)}
                        </div>
                        <div className="mt-4 grid grid-cols-3 gap-3" data-testid="odds">
                            <Outcome label="Target first" share={result.target} color="var(--success)" hint={`+${target}%`} />
                            <Outcome label="Neither" share={result.neither} color="var(--border)" hint={`sold after ${days} days`} />
                            <Outcome label="Stop-loss first" share={result.stop} color="var(--danger)" hint={`−${stop}% or worse`} />
                        </div>
                    </div>
                    <p className="rounded-xl bg-fill px-4 py-3 text-sm text-text">
                        On average this made <Return value={result.average} /> a time. Simply holding for {days} days made <Return value={result.holding} />.
                    </p>
                    {error && <Alert>{error}</Alert>}
                    <div className="flex flex-wrap items-center gap-4">
                        {user ? <button onClick={save} disabled={saving} className="button-main"><Target className="h-4 w-4" /> {saving ? 'Saving...' : 'Watch these prices'}</button>
                            : <SignInLink className="button-main"><Target className="h-4 w-4" /> Sign in to watch these</SignInLink>}
                        <p className="max-w-sm text-xs text-muted">We tell you when one is reached, usually the same day. <Link to="/settings" className="link">Get it on your phone</Link>. FundX doesn't place orders.</p>
                    </div>
                </div>
            ) : <p className="py-10 text-center text-sm text-muted">There aren't enough daily prices for this many days.</p>}
        </div>
    );
};

/** Tries a target and stop-loss on a share's own past prices. */
const PlanTester = ({ symbol, onSaved }) => {
    const { data, error, loading, reload } = useApi(`/market/candles?symbol=${encodeURIComponent(symbol)}`);
    if (!data) return error && !loading ? <LoadError error={error} onRetry={error.status === 404 ? null : reload} /> : <Skeleton className="h-56" />;
    return <Tester key={symbol} symbol={symbol} price={data.price} candles={data.candles} onSaved={onSaved} />;
};

export default PlanTester;
