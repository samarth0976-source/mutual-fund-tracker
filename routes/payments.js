import express from 'express';
import { checkOrder, isValidOrderId, PRO_DAYS } from '../lib/payments.js';
import { toPublicUser } from '../lib/userStore.js';

export const createPaymentRoutes = ({ cashfree, userStore, authenticate }) => {
    const router = express.Router();

    router.use(authenticate, (req, res, next) => {
        if (cashfree.isConfigured) return next();
        console.error('CASHFREE_APP_ID and CASHFREE_SECRET are not set');
        res.status(503).json({ error: 'Payments are not available right now' });
    });

    const createOrder = (prefix) => async (req, res) => {
        const user = await userStore.findById(req.user.id);
        if (!user) return res.status(404).json({ error: 'User not found' });
        try {
            const order = await cashfree.createOrder(user, prefix);
            res.json({ order_id: order.order_id, payment_session_id: order.payment_session_id });
        } catch (error) {
            // Log only Cashfree's reply: the full error includes our API secret
            console.error('Error creating order:', error.response?.data || error.message);
            res.status(502).json({ error: 'Failed to create order' });
        }
    };

    router.post('/create-order', createOrder('ORDER'));
    router.post('/renew', createOrder('RENEW'));

    // Activates Pro for a paid order. Safe to call repeatedly: each order counts once.
    router.post('/verify', async (req, res) => {
        const { orderId } = req.body || {};
        if (!isValidOrderId(orderId)) {
            return res.status(400).json({ error: 'A valid orderId is required' });
        }

        let status;
        try {
            status = checkOrder(await cashfree.getOrder(orderId), req.user.id);
        } catch (error) {
            console.error('Error verifying payment:', error.response?.data || error.message);
            return res.status(502).json({ error: 'Verification failed' });
        }

        if (status === 'not_found') {
            return res.status(404).json({ success: false, status, message: 'Order not found' });
        }
        if (status !== 'paid') {
            return res.json({ success: false, status, message: 'Payment not verified' });
        }

        const user = await userStore.redeemOrder(req.user.id, orderId, PRO_DAYS);
        if (!user) {
            console.error(`Order ${orderId} is paid but its user no longer exists`);
            return res.status(404).json({ success: false, message: 'User not found' });
        }
        res.json({ success: true, message: 'Subscription activated', user: toPublicUser(user) });
    });

    return router;
};
