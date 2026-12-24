import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../services/api';
import { formatDate } from '../utils/format';

// Cashfree can take a few seconds to mark an order as paid
const PENDING_RETRIES = 5;
const PENDING_RETRY_MS = 3000;

const PaymentStatus = () => {
    const [searchParams] = useSearchParams();
    const orderId = searchParams.get('order_id');
    const navigate = useNavigate();
    const { refreshUser } = useAuth();
    const [status, setStatus] = useState(orderId ? 'verifying' : 'error');
    const [attempt, setAttempt] = useState(0); // Increase to check again
    const [countdown, setCountdown] = useState(5);
    const [user, setUser] = useState(null);

    useEffect(() => {
        if (!orderId) return;
        let cancelled = false;

        const verifyOnce = () => api('/payment/verify', { method: 'POST', body: { orderId } });

        const verifyPayment = async () => {
            try {
                let data = await verifyOnce();
                for (let i = 0; i < PENDING_RETRIES && data.status === 'pending' && !cancelled; i++) {
                    await new Promise(resolve => setTimeout(resolve, PENDING_RETRY_MS));
                    if (!cancelled) data = await verifyOnce();
                }
                if (cancelled) return;

                if (data.success) {
                    setUser(data.user);
                    setStatus('success');
                    refreshUser(); // Update context user state
                } else {
                    setStatus(data.status === 'pending' ? 'pending' : 'failed');
                }
            } catch (error) {
                console.error("Verification error:", error);
                if (!cancelled) setStatus('error');
            }
        };

        verifyPayment();
        return () => { cancelled = true; };
    }, [orderId, attempt, refreshUser]);

    useEffect(() => {
        if (status !== 'success') return;
        if (countdown === 0) {
            navigate('/');
            return;
        }
        const timer = setTimeout(() => setCountdown(countdown - 1), 1000);
        return () => clearTimeout(timer);
    }, [status, countdown, navigate]);

    const checkAgain = () => {
        setStatus('verifying');
        setAttempt(attempt + 1);
    };

    return (
        <div className="py-10 flex items-center justify-center">
            <div className="bg-surface border border-border p-8 rounded-xl shadow-lg max-w-md w-full text-center">
                {status === 'verifying' && (
                    <>
                        <div className="animate-spin rounded-full h-12 w-12 border-2 border-border border-t-primary mx-auto mb-4"></div>
                        <h2 className="text-xl font-semibold text-text">Verifying Payment...</h2>
                    </>
                )}

                {status === 'success' && (
                    <>
                        <div className="w-16 h-16 bg-success/10 rounded-full flex items-center justify-center mx-auto mb-4">
                            <svg className="w-8 h-8 text-success" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                            </svg>
                        </div>
                        <h2 className="text-2xl font-bold text-success mb-2">Payment Successful!</h2>
                        <p className="text-muted mb-2">Your Pro subscription is now active.</p>
                        {user && (
                            <p className="text-sm text-muted mb-4">Valid until: {formatDate(user.subscriptionExpiry)}</p>
                        )}
                        <p className="text-sm text-muted mt-4">
                            Redirecting to dashboard in <span className="font-bold text-primary">{countdown}</span> seconds...
                        </p>
                    </>
                )}

                {status === 'failed' && (
                    <>
                        <div className="w-16 h-16 bg-danger/10 rounded-full flex items-center justify-center mx-auto mb-4">
                            <svg className="w-8 h-8 text-danger" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </div>
                        <h2 className="text-2xl font-bold text-danger mb-2">Payment Failed</h2>
                        <p className="text-muted">We couldn't verify your payment.</p>
                        <button
                            onClick={() => navigate('/payment')}
                            className="mt-6 bg-primary text-white px-6 py-2 rounded-lg hover:opacity-90"
                        >
                            Try Again
                        </button>
                    </>
                )}

                {(status === 'pending' || status === 'error') && (
                    <>
                        <h2 className="text-2xl font-bold text-warning mb-2">
                            {status === 'pending' ? 'Payment Processing' : "Couldn't Check Your Payment"}
                        </h2>
                        <p className="text-muted">
                            {orderId
                                ? "If money has left your account, please don't pay again. Check again in a minute."
                                : 'This link has no order number.'}
                        </p>
                        {orderId && (
                            <>
                                <p className="text-sm text-muted mt-2">Order: {orderId}</p>
                                <button
                                    onClick={checkAgain}
                                    className="mt-6 bg-primary text-white px-6 py-2 rounded-lg hover:opacity-90"
                                >
                                    Check Again
                                </button>
                            </>
                        )}
                    </>
                )}
            </div>
        </div>
    );
};

export default PaymentStatus;
