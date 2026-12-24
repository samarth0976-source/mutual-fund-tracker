import { fetchNextData } from './http.js';

const NEWS_URL = 'https://groww.in/market-news/stocks';
const NEWS_TTL = 15 * 60 * 1000;
const MAX_NEWS = 20;

const text = (value) => (typeof value === 'string' && value.trim()) || null;

/** Groww gives Indian time without saying so */
const toIsoTime = (value) => {
    const date = new Date(`${value}+05:30`);
    return isNaN(date) ? null : date.toISOString();
};

/** Turns Groww's stories into ours, newest first. `symbol` opens the company's page in the app. */
export const parseNews = (stories) => stories
    .filter(story => text(story?.data?.title))
    .map(({ postId, publishedAt, data }) => {
        const company = data.cta?.find(link => link.type === 'STOCK');
        return {
            id: String(postId),
            title: text(data.title),
            // The last paragraph only names Groww's own supplier
            summary: text(text(data.body)?.replace(/\n+Source:[^\n]*$/, '')),
            company: text(company?.ctaText),
            symbol: text(company?.meta?.nseScriptCode),
            publishedAt: toIsoTime(publishedAt)
        };
    })
    .sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''))
    .slice(0, MAX_NEWS);

export const createNews = (cache) => ({
    getNews: () => cache.get('news', NEWS_TTL, async () => {
        const news = parseNews((await fetchNextData(NEWS_URL)).data?.news || []);
        if (!news.length) throw new Error('No news found on the page');
        return news;
    })
});
