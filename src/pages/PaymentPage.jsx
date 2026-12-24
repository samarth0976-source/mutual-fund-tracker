import { useState } from 'react';
import { Check, Layers, MessageCircle, ScanSearch } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { useTitle } from '../hooks/useTitle';
import { payForPro } from '../services/payments';
import { formatDate } from '../utils/format';

const FEATURES = [
    [ScanSearch, 'Portfolio X-ray', 'The companies and sectors you really own through all your funds, and what those funds cost you a year.'],
    [Layers, 'Fund overlap', 'How much any two funds hold the same shares, and which ones.'],
    [MessageCircle, 'Priority support', 'Messages from Pro members are answered first.']
];
const FREE = ['Portfolio with SIPs and XIRR', 'Search, funds, stocks, ETFs and IPOs', 'Compare up to four funds', 'All calculators and watchlists'];

const PaymentPage = () => {
    const { user } = useAuth();
    const navigate = useNavigate();
    const [paying, setPaying] = useState(false);
    const [error, setError] = useState(null);
    useTitle('FundX Pro');

    const subscribe = async () => {
        setPaying(true);
        setError(null);
        try {
            navigate(`/payment/status?order_id=${await payForPro()}`);
        } catch (err) {
            setError(err.message);
            setPaying(false);
        }
    };

    return (
        <div className="mx-auto max-w-4xl py-4">
            <h1 className="font-display text-4xl font-semibold tracking-tight lg:text-5xl">Know what's inside your money</h1>
            <p className="mt-3 max-w-xl text-muted">Everything you need to track is free. Pro looks deeper.</p>
            <div className="mt-8 grid items-start gap-5 md:grid-cols-[1.5fr_1fr]">
                <section className="card p-6 lg:p-8" aria-label="FundX Pro">
                    <ul className="space-y-6">
                        {FEATURES.map(([Icon, title, text]) => (
                            <li key={title} className="flex gap-4">
                                <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary"><Icon className="h-5 w-5" /></span>
                                <div><p className="font-semibold text-text">{title}</p><p className="mt-0.5 text-sm text-muted">{text}</p></div>
                            </li>
                        ))}
                    </ul>
                    <div className="mt-8 border-t border-border pt-6">
                        {user.isPro ? (
                            <p className="rounded-xl bg-success/10 p-4 text-sm text-success">
                                You already have Pro{user.subscriptionExpiry ? ` until ${formatDate(user.subscriptionExpiry)}` : ''}. See your <Link to="/profile" className="underline">profile</Link>.
                            </p>
                        ) : (
                            <div className="space-y-4">
                                <p className="text-4xl font-semibold tracking-tight">₹50 <span className="text-sm font-normal tracking-normal text-muted">for 30 days</span></p>
                                {error && <Alert>{error}</Alert>}
                                <button onClick={subscribe} disabled={paying} className="button-main w-full !py-3.5 text-base">{paying ? 'Opening payment...' : 'Get Pro'}</button>
                                <p className="text-xs text-muted">Paid through Cashfree. It doesn't renew by itself. See our <Link to="/refunds" className="link">refund policy</Link>.</p>
                            </div>
                        )}
                    </div>
                </section>
                <section className="rounded-2xl border border-border p-6" aria-label="Included for free">
                    <h2 className="font-display text-lg font-semibold">Free for everyone</h2>
                    <ul className="mt-4 space-y-3 text-sm text-muted">{FREE.map(text => <li key={text} className="flex gap-3"><Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-success" />{text}</li>)}</ul>
                </section>
            </div>
        </div>
    );
};

export default PaymentPage;
