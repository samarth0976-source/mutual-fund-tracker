import { useState } from 'react';
import { Check, CreditCard } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { payForPro } from '../services/payments';
import { formatDate } from '../utils/format';

const FEATURES = [
    ['Quick search', 'Find any fund from every page, without opening the fund list.'],
    ['Priority support', 'Messages from Pro members are answered first.'],
    ['Support FundX', 'Helps keep market data and the app running.']
];

const PaymentPage = () => {
    const { user } = useAuth();
    const navigate = useNavigate();
    const [paying, setPaying] = useState(false);
    const [error, setError] = useState(null);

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
        <div className="max-w-lg mx-auto bg-surface border border-border rounded-2xl p-6 lg:p-8">
            <p className="text-sm text-primary font-semibold mb-1">FundX Pro</p>
            <h1 className="text-2xl font-bold text-text mb-6">Upgrade to Pro</h1>
            <ul className="space-y-4 mb-8">
                {FEATURES.map(([title, text]) => (
                    <li key={title} className="flex gap-3">
                        <Check className="h-5 w-5 text-success flex-shrink-0 mt-0.5" />
                        <div><p className="font-medium text-text">{title}</p><p className="text-sm text-muted">{text}</p></div>
                    </li>
                ))}
            </ul>

            {user.isPro ? (
                <p className="p-4 rounded-xl bg-success/10 text-success text-sm">
                    You already have Pro{user.subscriptionExpiry ? ` until ${formatDate(user.subscriptionExpiry)}` : ''}.
                    See your <Link to="/profile" className="underline">profile</Link>.
                </p>
            ) : (
                <div className="space-y-4">
                    <p className="text-3xl font-bold text-text">₹50 <span className="text-sm text-muted font-normal">for 30 days</span></p>
                    {error && <Alert>{error}</Alert>}
                    <button onClick={subscribe} disabled={paying} className="w-full flex justify-center items-center gap-2 px-4 py-3 rounded-xl font-medium text-white bg-primary hover:opacity-90 disabled:opacity-60">
                        <CreditCard className="h-5 w-5" /> {paying ? 'Opening payment...' : 'Subscribe now'}
                    </button>
                    <p className="text-xs text-center text-muted">
                        Paid securely through Cashfree. It doesn't renew by itself. See our <Link to="/refunds" className="text-primary hover:underline">refund policy</Link>.
                    </p>
                </div>
            )}
        </div>
    );
};

export default PaymentPage;
