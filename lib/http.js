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
