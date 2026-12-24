// Vite only fills in these values when each one is written out in full

// Address of the backend. Leave both variables unset when the backend serves the frontend itself.
export const API_URL = import.meta.env.VITE_BACKEND_URL
    || import.meta.env.VITE_API_URL
    || (import.meta.env.DEV ? 'http://localhost:3001' : '');

// Shown on the contact page when set
export const SUPPORT_EMAIL = import.meta.env.VITE_SUPPORT_EMAIL || '';
export const SUPPORT_PHONE = import.meta.env.VITE_SUPPORT_PHONE || '';

// "sandbox" for test payments
export const CASHFREE_MODE = import.meta.env.VITE_CASHFREE_MODE || 'production';
