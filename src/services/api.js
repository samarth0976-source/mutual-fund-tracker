import { API_URL } from '../config';

export const SESSION_EXPIRED_EVENT = 'fundx:session-expired';

export class ApiError extends Error {
    constructor(message, status = 0) {
        super(message);
        this.status = status; // 0 when the server couldn't be reached
    }
}

/** Calls the backend with the saved login and returns its JSON. Throws ApiError on any failure. */
export const api = async (path, { method = 'GET', body } = {}) => {
    const token = localStorage.getItem('token');

    let response;
    try {
        response = await fetch(`${API_URL}/api${path}`, {
            method,
            headers: {
                ...(token && { Authorization: `Bearer ${token}` }),
                ...(body && { 'Content-Type': 'application/json' })
            },
            body: body && JSON.stringify(body)
        });
    } catch {
        throw new ApiError("Can't reach the server. Check your connection and try again.");
    }

    const data = await response.json().catch(() => null);
    if (response.ok && data) return data;

    if (token && ['Invalid or expired token', 'Access token required'].includes(data?.error)) {
        window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    }
    throw new ApiError(data?.error || data?.message || 'Something went wrong. Please try again.', response.status || 500);
};
