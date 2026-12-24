import crypto from 'crypto';
import axios from 'axios';

export const PRO_PRICE = 50;
export const PRO_CURRENCY = 'INR';
export const PRO_DAYS = 30;

const ORDER_ID_PATTERN = /^[A-Za-z0-9_-]{3,50}$/;
export const isValidOrderId = (orderId) => typeof orderId === 'string' && ORDER_ID_PATTERN.test(orderId);

export const createCashfreeClient = ({ appId, secret, baseUrl, returnUrlBase }) => {
    const isConfigured = Boolean(appId?.trim() && secret?.trim());

    const http = axios.create({
        baseURL: baseUrl,
        timeout: 15000,
        headers: {
            'x-client-id': appId?.trim(),
            'x-client-secret': secret?.trim(),
            'x-api-version': '2025-01-01',
            'Accept': 'application/json'
        }
    });

    const createOrder = async (user, prefix) => {
        const orderId = `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
        const { data } = await http.post('/orders', {
            order_amount: PRO_PRICE,
            order_currency: PRO_CURRENCY,
            order_id: orderId,
            customer_details: {
                customer_id: String(user.id),
                customer_phone: '9999999999',
                customer_name: user.username,
                customer_email: user.email
            },
            order_meta: {
                return_url: `${returnUrlBase}/payment/status?order_id=${orderId}`
            }
        });
        return data;
    };

    /** Returns the order as Cashfree has it, or null if it doesn't exist. */
    const getOrder = async (orderId) => {
        try {
            const { data } = await http.get(`/orders/${encodeURIComponent(orderId)}`);
            return data;
        } catch (error) {
            if (error.response?.status === 404) return null;
            throw error;
        }
    };

    return { isConfigured, createOrder, getOrder };
};

/**
 * Decides whether an order from Cashfree entitles this user to Pro.
 * Returns 'paid', 'pending', 'failed' or 'not_found'.
 */
export const checkOrder = (order, userId) => {
    // Someone else's order is reported the same way as a missing one.
    if (!order || order.customer_details?.customer_id !== String(userId)) return 'not_found';
    if (order.order_status === 'ACTIVE') return 'pending';
    if (order.order_status !== 'PAID') return 'failed';

    const amountIsRight = Number(order.order_amount) >= PRO_PRICE && order.order_currency === PRO_CURRENCY;
    return amountIsRight ? 'paid' : 'failed';
};
