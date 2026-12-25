import { mapLimit } from './http.js';
import { buildPortfolio } from './portfolio.js';

/** Reads what people entered and adds prices. `PortfolioEntry` is null without a database. */
export const createHoldings = ({ PortfolioEntry, funds, market }) => {
    /** Prices and details for one investment. Null if it can't be found. */
    const loadItem = async (type, itemId) => {
        if (type === 'mf') {
            const [fund, navs] = await Promise.all([funds.getDetails(itemId), funds.getNavs(itemId)]);
            if (!fund || !navs) return null;
            return {
                name: fund.name,
                prices: navs.history,
                splits: [],
                quote: { price: fund.nav, changePercent: fund.return1d },
                info: {
                    category: fund.category, subCategory: fund.subCategory, fundHouse: fund.fundHouse,
                    expenseRatio: fund.expenseRatio, risk: fund.risk
                },
                details: fund
            };
        }
        const security = await market.findSecurity(itemId);
        if (!security || security.symbol !== itemId || security.type !== type) return null;
        const { prices, splits } = await market.getHistory(security);
        return {
            name: security.name,
            prices: prices.map(({ time, close }) => ({ time, value: close })),
            splits,
            quote: security,
            info: type === 'etf'
                ? { category: 'ETF', subCategory: security.focus || security.assetClass, expenseRatio: security.expenseRatio }
                : { category: 'Stock', subCategory: security.sector }
        };
    };

    const loadPositions = async (entries) => {
        const groups = Map.groupBy(entries, entry => `${entry.type}:${entry.itemId}`);
        const unavailable = [];
        const positions = await mapLimit([...groups.values()], 8, async (group) => {
            const { type, itemId, name } = group[0];
            const item = await loadItem(type, itemId).catch(error => {
                console.warn(`Portfolio item ${type} ${itemId} unavailable:`, error.message);
                return null;
            });
            if (!item) {
                unavailable.push(name);
                return null;
            }
            return { ...item, type, itemId, entries: group };
        });
        return { positions: positions.filter(Boolean), unavailable };
    };

    const findEntries = (userId, filter = {}) => PortfolioEntry.find({ userId: String(userId), ...filter }).sort({ date: -1, createdAt: -1 }).lean();

    /** Everything someone holds, with today's prices */
    const load = async (userId) => {
        // Leave out the notes on units that statements started with, where nothing is missing
        const entries = (await findEntries(userId)).filter(entry => !entry.opening || entry.units);
        const [{ positions, unavailable }, benchmark] = await Promise.all([
            loadPositions(entries),
            entries.length ? market.getBenchmark().then(b => b.value, () => []) : []
        ]);
        return { entries, positions, unavailable, portfolio: buildPortfolio(positions, benchmark) };
    };

    return { loadItem, findEntries, load, isAvailable: Boolean(PortfolioEntry) };
};
