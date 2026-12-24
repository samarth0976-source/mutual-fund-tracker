import axios from 'axios';

// The public data sites reject requests that don't look like a browser
export const http = axios.create({
    timeout: 15000,
    headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9'
    }
});

/** Reads the JSON that Next.js sites embed in their pages. */
export const fetchNextData = async (url) => {
    const { data: html } = await http.get(url, { responseType: 'text' });
    const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    if (!match) throw new Error(`No page data found at ${url}`);
    return JSON.parse(match[1]).props.pageProps;
};

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Returns a function that runs `load` and tries again when a site is too busy or refuses more requests.
 * Everything that uses the same one waits together, so the site gets a real break.
 */
export const createPatience = ({ tries = 5, waitMs = 5000 } = {}) => {
    let pausedUntil = 0;
    return async (load) => {
        for (let attempt = 1; ; attempt++) {
            while (Date.now() < pausedUntil) await sleep(pausedUntil - Date.now());
            try {
                return await load();
            } catch (error) {
                const status = error.response?.status;
                // No answer at all, or one that says to come back later
                const isTemporary = error.isAxiosError && (!status || status === 403 || status === 429 || status >= 500);
                if (!isTemporary || attempt === tries) throw error;
                const asked = Number(error.response?.headers?.['retry-after']) * 1000 || 0;
                pausedUntil = Math.max(pausedUntil, Date.now() + Math.min(Math.max(asked, waitMs * 2 ** (attempt - 1)), 60 * 1000));
            }
        }
    };
};

/** Runs `task` over `items`, at most `limit` at a time. */
export const mapLimit = async (items, limit, task) => {
    const results = new Array(items.length);
    let next = 0;
    const worker = async () => {
        while (next < items.length) {
            const index = next++;
            results[index] = await task(items[index]);
        }
    };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
    return results;
};
