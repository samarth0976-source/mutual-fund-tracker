import { http } from './http.js';

const NEWS_URL = 'https://www.moneycontrol.com/news/business/markets/';
const NEWS_TTL = 30 * 60 * 1000;

const ENTITIES = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—' };

const toText = (html = '') => html
    .replace(/<[^>]*>/g, '')
    .replace(/&(?:#(\d{1,6})|#x([\da-f]{1,5})|(\w+));/gi, (whole, decimal, hex, name) => {
        if (name) return ENTITIES[name.toLowerCase()] ?? whole;
        return String.fromCodePoint(decimal ? Number(decimal) : parseInt(hex, 16));
    })
    .trim();

/** Reads the article list from the page. Each article is a list item with a headline link and a date. */
export const parseNews = (html) => {
    const news = new Map();
    for (const [, item] of html.matchAll(/<li[^>]*\bclearfix\b[^>]*>([\s\S]*?)<\/li>/g)) {
        const headline = item.match(/<h2[^>]*>\s*<a[^>]*?\bhref="(https:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/);
        const title = toText(headline?.[2]);
        if (!title) continue;
        const url = toText(headline[1]);
        const published = toText(item.match(/<span[^>]*>([\s\S]*?)<\/span>/)?.[1]) || null;
        news.set(url, { id: url, title, url, source: 'Moneycontrol', published });
    }
    return [...news.values()].slice(0, 10);
};

export const createNews = (cache) => ({
    getNews: () => cache.get('news', NEWS_TTL, async () => {
        const { data } = await http.get(NEWS_URL, { timeout: 8000, responseType: 'text' });
        const news = parseNews(data);
        if (!news.length) throw new Error('No news found on the page');
        return news;
    })
});
