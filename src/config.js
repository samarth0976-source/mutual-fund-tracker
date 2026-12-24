// Address of the backend. Leave both variables unset when the backend serves the frontend itself.
export const API_URL = import.meta.env.VITE_BACKEND_URL
    || import.meta.env.VITE_API_URL
    || (import.meta.env.DEV ? 'http://localhost:3001' : '');
