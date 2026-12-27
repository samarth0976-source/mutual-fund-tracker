const PAGES = ['/', '/finder', '/trade', '/market', '/stocks', '/etf', '/ipo', '/tools', '/compare', '/contact', '/terms', '/privacy'];

/** The paths anyone can open: main pages, and one for each fund, share, ETF and recent IPO. Skips a kind that can't be loaded now. */
export const listPages = async ({ funds, market, ipos }) => {
    const found = await Promise.allSettled([
        funds.getCatalog().then(({ value }) => value.map(fund => `/fund/${fund.code}`)),
        market.getStocks().then(({ value }) => value.map(stock => `/stock/${encodeURIComponent(stock.symbol)}`)),
        market.getEtfs().then(({ value }) => value.map(etf => `/stock/${encodeURIComponent(etf.symbol)}`)),
        ipos.getIpos().then(({ value }) => [...value.ongoing, ...value.upcoming, ...value.closed].map(ipo => `/ipo/${encodeURIComponent(ipo.id)}`))
    ]);
    return [...new Set([...PAGES, ...found.flatMap(result => result.value || [])])];
};

const escapeXml = (text) => text.replace(/&/g, '&amp;').replace(/'/g, '&apos;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export const toSitemap = (siteUrl, paths) => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map(path => `<url><loc>${escapeXml(siteUrl + path)}</loc></url>`).join('\n')}
</urlset>
`;
