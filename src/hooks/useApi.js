import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api';

const EMPTY = { path: null, attempt: 0, data: null, error: null };

// Last result for each path, shown at once when returning to a page while fresh data loads
const recent = new Map();
export const clearApiCache = () => recent.clear();

/**
 * Loads `path` from the backend, again every `refreshMs` if set. Pass a null path to load nothing.
 * When a refresh fails, `data` keeps the last good result and `error` is set too.
 */
export const useApi = (path, { refreshMs } = {}) => {
    const [state, setState] = useState(EMPTY);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        if (!path) return;
        let cancelled = false;

        const load = async () => {
            try {
                const data = await api(path);
                recent.set(path, data);
                if (!cancelled) setState({ path, attempt, data, error: null });
            } catch (error) {
                if (!cancelled) setState({ path, attempt, data: recent.get(path) ?? null, error });
            }
        };

        load();
        const timer = refreshMs && setInterval(load, refreshMs);
        return () => {
            cancelled = true;
            clearInterval(timer);
        };
    }, [path, attempt, refreshMs]);

    const reload = useCallback(() => setAttempt(current => current + 1), []);
    const isCurrent = state.path === path;

    return {
        data: (isCurrent ? state.data : recent.get(path)) ?? null,
        error: isCurrent ? state.error : null,
        loading: Boolean(path) && !(isCurrent && state.attempt === attempt),
        reload
    };
};
