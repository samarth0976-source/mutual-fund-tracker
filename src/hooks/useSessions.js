import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../services/api';

const KEY = 'tradeSessions';
const KEPT = 200; // In the browser
const AT_ONCE = 30000; // Characters in one request

const read = () => {
    try {
        const saved = JSON.parse(localStorage.getItem(KEY));
        // Days from before the coach have only a date and a result
        return Array.isArray(saved) ? saved.filter(item => item?.date).map((item, i) => ({ id: `before-${item.date}-${i}`, at: 0, charges: 0, trades: [], owner: null, ...item })) : [];
    } catch {
        return [];
    }
};
const write = (sessions) => {
    const kept = sessions.slice(-KEPT);
    localStorage.setItem(KEY, JSON.stringify(kept));
    return kept;
};

/**
 * Finished practice days, oldest first. They stay in this browser until someone signs in, and then move to
 * their account. `owner` in the browser is who a day belongs to, so that the next person to sign in here
 * doesn't get it.
 */
export const useSessions = () => {
    const { user } = useAuth();
    const userId = user?.id ?? null;
    const [local, setLocal] = useState(read);
    const [saved, setSaved] = useState({ userId: null, sessions: null });
    const [problem, setProblem] = useState(null); // For whom saving failed
    const isBusy = useRef(false);

    const mine = useMemo(() => local.filter(({ owner }) => owner === null || owner === userId), [local, userId]);
    const waiting = useMemo(() => mine.filter(({ isRefused }) => !isRefused), [mine]);
    const own = userId && saved.userId === userId ? saved.sessions : null;
    const sessions = useMemo(() => {
        const known = new Set(own?.map(({ id }) => id));
        return [...(own || []), ...mine.filter(({ id }) => !known.has(id))].sort((a, b) => a.at - b.at);
    }, [own, mine]);

    useEffect(() => {
        if (!userId || own || problem === userId) return;
        let isOn = true;
        api('/practice').then(data => isOn && setSaved({ userId, sessions: data.sessions }), () => isOn && setProblem(userId));
        return () => { isOn = false; };
    }, [userId, own, problem]);

    // Moves what is only here to the account, some at a time
    useEffect(() => {
        if (!own || !waiting.length || isBusy.current || problem === userId) return;
        isBusy.current = true;
        let length = 0;
        const sent = waiting.filter((session, i) => (length += JSON.stringify(session).length) < AT_ONCE || i === 0);
        const ids = new Set(sent.map(({ id }) => id));
        api('/practice', { method: 'POST', body: { sessions: sent } }).then(data => {
            isBusy.current = false;
            setSaved({ userId, sessions: data.sessions });
            setLocal(write(read().filter(({ id }) => !ids.has(id))));
        }, error => {
            isBusy.current = false;
            // One that the server doesn't accept must not keep the others from being saved
            if ([400, 413].includes(error.status)) setLocal(write(read().map(session => (ids.has(session.id) ? { ...session, isRefused: true } : session))));
            else setProblem(userId);
        });
    }, [own, waiting, userId, problem]);

    const add = useCallback((session) => {
        setProblem(null); // Worth another try
        setLocal(write([...read().filter(({ id }) => id !== session.id), { ...session, owner: userId }]));
    }, [userId]);

    const clear = useCallback(async () => {
        if (userId) {
            await api('/practice', { method: 'DELETE' });
            setSaved({ userId, sessions: [] });
        }
        setLocal(write(read().filter(({ owner }) => owner !== null && owner !== userId)));
    }, [userId]);

    return { sessions, add, clear, isSaved: Boolean(own) && !waiting.length, isLoading: Boolean(userId) && !own && problem !== userId };
};
