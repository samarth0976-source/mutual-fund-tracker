const REDIS_PREFIX = 'fundx:v2:';
const REDIS_TTL_SECONDS = 7 * 24 * 60 * 60;
const MAX_ENTRIES = 2000;
const RETRY_AFTER_MS = 60 * 1000;

/**
 * Remembers results in memory and, for `persist: true`, in Redis so they survive restarts.
 * If a refresh fails, the last good result is returned with its original `fetchedAt`,
 * so callers can show how old the data is.
 */
export const createCache = (redis = null) => {
    const memory = new Map();
    const pending = new Map();

    const remember = (key, entry) => {
        memory.delete(key);
        memory.set(key, entry);
        if (memory.size > MAX_ENTRIES) memory.delete(memory.keys().next().value);
    };

    const readRedis = async (key) => {
        try {
            return await redis.get(REDIS_PREFIX + key);
        } catch (error) {
            console.warn('Redis read failed:', error.message);
            return null;
        }
    };

    const refresh = async (key, load, persist, old) => {
        try {
            const entry = { value: await load(), fetchedAt: Date.now() };
            remember(key, entry);
            if (persist && redis) {
                redis.set(REDIS_PREFIX + key, entry, { ex: REDIS_TTL_SECONDS })
                    .catch(error => console.warn('Redis write failed:', error.message));
            }
            return entry;
        } catch (error) {
            if (!old) throw error;
            console.warn(`Could not refresh ${key}, using older data:`, error.message);
            remember(key, { ...old, retryAt: Date.now() + RETRY_AFTER_MS });
            return old;
        }
    };

    /** Returns { value, fetchedAt }, calling `load` when the stored result is older than `ttl`. */
    const get = async (key, ttl, load, { persist = false } = {}) => {
        let entry = memory.get(key);
        if (!entry && persist && redis) {
            entry = await readRedis(key);
            if (entry) remember(key, entry);
        }
        if (entry && (Date.now() - entry.fetchedAt < ttl || Date.now() < entry.retryAt)) return entry;

        // Requests that arrive while a refresh is running share it
        if (!pending.has(key)) {
            pending.set(key, refresh(key, load, persist, entry).finally(() => pending.delete(key)));
        }
        return pending.get(key);
    };

    const clear = async () => {
        memory.clear();
        if (!redis) return;
        const keys = await redis.keys(`${REDIS_PREFIX}*`);
        if (keys.length) await redis.del(...keys);
    };

    return { get, clear };
};
