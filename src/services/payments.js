import { CASHFREE_MODE } from '../config';
import { api } from './api';

const SDK_URL = 'https://sdk.cashfree.com/js/v3/cashfree.js';

const loadCashfree = () => new Promise((resolve, reject) => {
    if (window.Cashfree) return resolve();
    const script = document.createElement('script');
    script.src = SDK_URL;
    script.onload = resolve;
    script.onerror = () => {
        script.remove();
        reject(new Error('The payment window could not load. Please try again.'));
    };
    document.head.append(script);
});

/** Opens the payment window for a new subscription or a renewal. Returns the order ID once completed. */
export const payForPro = async ({ renew = false } = {}) => {
    await loadCashfree();
    const order = await api(renew ? '/payment/renew' : '/payment/create-order', { method: 'POST' });
    const result = await new window.Cashfree({ mode: CASHFREE_MODE }).checkout({
        paymentSessionId: order.payment_session_id,
        redirectTarget: '_modal'
    });
    if (result.error) throw new Error('Payment cancelled or failed. Please try again.');
    return order.order_id;
};
