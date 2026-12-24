import React, { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { API_URL } from '../config';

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

        const verifyOnce = async () => {
            const response = await fetch(`${API_URL}/api/payment/verify`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${localStorage.getItem('token')}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ orderId })
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || data.message || 'Verification failed');
            return data;
        };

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
        <div className="min-h-screen flex items-center justify-center bg-gray-50">
            <div className="bg-white p-8 rounded-xl shadow-lg max-w-md w-full text-center">
                {status === 'verifying' && (
                    <>
                        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
                        <h2 className="text-xl font-semibold">Verifying Payment...</h2>
                    </>
                )}

                {status === 'success' && (
                    <>
                        <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
                            <svg className="w-8 h-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                            </svg>
                        </div>
                        <h2 className="text-2xl font-bold text-green-600 mb-2">Payment Successful!</h2>
                        <p className="text-gray-600 mb-2">Your Pro subscription is now active.</p>
                        {user && (
                            <p className="text-sm text-gray-500 mb-4">Valid until: {new Date(user.subscriptionExpiry).toLocaleDateString('en-IN', {
                                year: 'numeric',
                                month: 'long',
                                day: 'numeric'
                            })}</p>
                        )}
                        <p className="text-sm text-gray-400 mt-4">
                            Redirecting to dashboard in <span className="font-bold text-blue-600">{countdown}</span> seconds...
                        </p>
                    </>
                )}

                {status === 'failed' && (
                    <>
                        <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
                            <svg className="w-8 h-8 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </div>
                        <h2 className="text-2xl font-bold text-red-600 mb-2">Payment Failed</h2>
                        <p className="text-gray-600">We couldn't verify your payment.</p>
                        <button
                            onClick={() => navigate('/payment')}
                            className="mt-6 bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700"
                        >
                            Try Again
                        </button>
                    </>
                )}

                {(status === 'pending' || status === 'error') && (
                    <>
                        <h2 className="text-2xl font-bold text-yellow-600 mb-2">
                            {status === 'pending' ? 'Payment Processing' : "Couldn't Check Your Payment"}
                        </h2>
                        <p className="text-gray-600">
                            {orderId
                                ? "If money has left your account, please don't pay again. Check again in a minute."
                                : 'This link has no order number.'}
                        </p>
                        {orderId && (
                            <>
                                <p className="text-sm text-gray-500 mt-2">Order: {orderId}</p>
                                <button
                                    onClick={checkAgain}
                                    className="mt-6 bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700"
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
