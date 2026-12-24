/* eslint-disable react-refresh/only-export-components -- a provider and its hook belong together */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { clearApiCache } from '../hooks/useApi';
import { api, SESSION_EXPIRED_EVENT } from '../services/api';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(() => Boolean(localStorage.getItem('token')));
    const [connectionError, setConnectionError] = useState(null);

    const logout = useCallback(() => {
        localStorage.removeItem('token');
        clearApiCache();
        setUser(null);
    }, []);

    const refreshUser = useCallback(async () => {
        if (!localStorage.getItem('token')) return;
        try {
            setUser((await api('/auth/user')).user);
            setConnectionError(null);
        } catch (error) {
            // Keep the login when the server is only unreachable or busy
            if ([401, 403, 404].includes(error.status)) logout();
            else setConnectionError(error);
        }
    }, [logout]);

    const retry = useCallback(async () => {
        setLoading(true);
        await refreshUser();
        setLoading(false);
    }, [refreshUser]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- checks the saved login once, on startup
        retry();
        window.addEventListener(SESSION_EXPIRED_EVENT, logout);
        return () => window.removeEventListener(SESSION_EXPIRED_EVENT, logout);
    }, [retry, logout]);

    const value = useMemo(() => {
        const signIn = async (path, body) => {
            const { token, user: signedIn } = await api(path, { method: 'POST', body });
            clearApiCache();
            localStorage.setItem('token', token);
            setConnectionError(null);
            setUser(signedIn);
        };
        return {
            user, loading, connectionError, retry, refreshUser, logout,
            login: (emailOrUsername, password) => signIn('/auth/login', { emailOrUsername, password }),
            signup: (username, email, password) => signIn('/auth/signup', { username, email, password })
        };
    }, [user, loading, connectionError, retry, refreshUser, logout]);

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => useContext(AuthContext);
