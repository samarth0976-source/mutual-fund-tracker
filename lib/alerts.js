import { mapLimit } from './http.js';
import { checkPlan, dayInIndia, readPrices } from './plans.js';

export const KINDS = ['prices', 'ratings', 'ipos'];
const NOT_AGAIN_FOR = 10 * 60 * 1000;
const PARALLEL = 4;

const rupees = (value) => `₹${value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const longDate = (date) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** What to say when a price was reached */
export const describePlan = ({ _id, symbol, name, target, stop }, { status, reachedOn }) => ({
    kind: 'prices', key: `plan:${_id}`, path: `/stock/${encodeURIComponent(symbol)}`,
    title: status === 'target' ? `${name} reached your target` : `${name} fell to your stop-loss`,
    text: `It ${status === 'target' ? `rose to ${rupees(target)}` : `fell to ${rupees(stop)}`} on ${longDate(reachedOn)}. Decide whether to sell or keep it.`
});

/** Items that are rated Avoid now and weren't before. New items don't count, as nothing changed about them. */
export const findWarnings = (before, now) => now.filter(({ itemId, verdict }) => verdict === 'avoid' && before[itemId] && before[itemId] !== 'avoid');

const describeWarning = ({ type, itemId, name, why }, isOwned, month) => ({
    kind: 'ratings', key: `avoid:${type}:${itemId}:${month}`, path: `/${type === 'mf' ? 'fund' : 'stock'}/${encodeURIComponent(itemId)}`,
    title: type === 'mf' ? `${name} is now among the lowest ranked` : `${name} is now rated Avoid`,
    text: `${why ? `${why}. ` : ''}${isOwned ? 'You own it' : 'It is on your watchlist'}. This doesn't mean you must sell today.`
});

export const describeIpo = ({ id, name, subscription, closeDate, demand }, today) => ({
    kind: 'ipos', key: `ipo:${id}`, path: `/ipo/${encodeURIComponent(id)}`,
    title: `${name} IPO: now rated Apply`,
    text: `It is subscribed ${subscription} times, and ${demand.openedHigher}% of ${demand.count} IPOs with similar demand opened higher. It closes ${closeDate === today ? 'today' : `on ${longDate(closeDate)}`}.`
});

/**
 * Looks for news that people asked to hear, saves it for the app and sends it to their phones.
 * `models` has Alert, AlertSetting, TradePlan, Watchlist, PortfolioEntry, Snapshot and User.
 */
export const createAlerts = ({ models, finder, market, holdings, push, isReady = () => true, clock = Date.now }) => {
    const { Alert, AlertSetting, TradePlan, Watchlist, PortfolioEntry, Snapshot, User } = models;
    let [checking, checkedAt] = [null, 0];

    /** Returns whether someone wants a kind of alert. Everyone does until they say otherwise. */
    const readWishes = async () => {
        const settings = new Map((await AlertSetting.find().lean()).map(setting => [setting.userId, setting]));
        return (userId, kind) => settings.get(String(userId))?.[kind] !== false;
    };

    /** Saves an alert and sends it, unless this person already got it. Returns whether it is new. */
    const tell = async (userId, alert) => {
        try {
            await Alert.create({ userId: String(userId), ...alert, createdAt: new Date(clock()) });
        } catch (error) {
            if (error.code === 11000) return false;
            throw error;
        }
        await push.send(userId, alert).catch(error => console.warn('Could not send a notification:', error.message));
        return true;
    };

    const checkPrices = async (wants) => {
        const plans = (await TradePlan.find({ alertedAt: null }).lean()).filter(plan => wants(plan.userId, 'prices'));
        let sent = 0;
        await mapLimit([...Map.groupBy(plans, plan => plan.symbol)], PARALLEL, async ([symbol, group]) => {
            const found = await readPrices(market, symbol).catch(() => null);
            if (!found) return;
            for (const plan of group) {
                const result = checkPlan(plan, { ...found, current: found.security.price }, clock());
                if (result.status === 'open') continue;
                if (await tell(plan.userId, describePlan(plan, result))) sent++;
                await TradePlan.updateOne({ _id: plan._id }, { alertedAt: new Date(clock()) });
            }
        });
        return sent;
    };

    /** Tells owners and watchers of what is rated Avoid since the last check */
    const checkRatings = async (wants) => {
        const verdicts = await finder.getVerdicts();
        if (!verdicts) return 0;
        const before = (await Snapshot.findById('alert-verdicts').lean())?.data;
        const month = dayInIndia(clock()).slice(0, 7);
        const warnings = before ? [
            ...findWarnings(before.shares, verdicts.shares).map(item => ({ ...item, type: 'stock' })),
            ...findWarnings(before.funds, verdicts.funds).map(item => ({ ...item, type: 'mf' }))
        ] : [];

        let sent = 0;
        if (warnings.length) {
            const keyOf = ({ type, itemId }) => `${type}:${itemId}`;
            const byKey = new Map(warnings.map(item => [keyOf(item), item]));
            const ids = warnings.map(item => item.itemId);
            const [owners, lists] = await Promise.all([PortfolioEntry.distinct('userId', { itemId: { $in: ids } }), Watchlist.find({ 'items.itemId': { $in: ids } }).lean()]);
            const watched = Map.groupBy(lists, list => list.userId);
            await mapLimit([...new Set([...owners, ...watched.keys()])].filter(userId => wants(userId, 'ratings')), PARALLEL, async (userId) => {
                // Someone may have sold what they once entered
                const owned = owners.includes(userId) ? new Set((await holdings.load(userId)).portfolio.holdings.map(keyOf)) : new Set();
                const seen = new Set((watched.get(userId) || []).flatMap(list => list.items.map(keyOf)));
                for (const [key, item] of byKey) {
                    if ((owned.has(key) || seen.has(key)) && await tell(userId, describeWarning(item, owned.has(key), month))) sent++;
                }
            });
        }
        const compact = (items) => Object.fromEntries(items.map(({ itemId, verdict }) => [itemId, verdict]));
        await Snapshot.findByIdAndUpdate('alert-verdicts', { data: { shares: compact(verdicts.shares), funds: compact(verdicts.funds) }, savedAt: new Date(clock()) }, { upsert: true });
        return sent;
    };

    const checkIpos = async (wants) => {
        const today = dayInIndia(clock());
        const chosen = (await finder.findIpos()).open.filter(ipo => ipo.verdict === 'apply' && ipo.closeDate >= today);
        if (!chosen.length) return 0;
        const users = (await User.find({}, '_id').lean()).map(user => String(user._id)).filter(userId => wants(userId, 'ipos'));
        let sent = 0;
        await mapLimit(users, PARALLEL, async (userId) => {
            for (const ipo of chosen) if (await tell(userId, describeIpo(ipo, today))) sent++;
        });
        return sent;
    };

    const checkAll = async () => {
        const wants = await readWishes();
        // One part failing shouldn't keep the others from being told
        const run = (name, check) => check(wants).catch(error => {
            console.error(`Could not check ${name}:`, error.message);
            return 0;
        });
        // Prices and IPOs are urgent, and ratings can take minutes
        const [prices, ipos] = await Promise.all([run('prices', checkPrices), run('IPOs', checkIpos)]);
        const ratings = await run('ratings', async () => {
            await finder.makeFresh();
            return checkRatings(wants);
        });
        checkedAt = clock();
        if (prices + ipos + ratings) console.log(`Alerts: ${prices} prices, ${ratings} ratings, ${ipos} IPOs`);
        return { prices, ratings, ipos };
    };

    /** Checks everything, unless that was just done. Anyone can ask, so it does no harm to ask often. */
    const check = async () => {
        if (!isReady() || (!checking && clock() - checkedAt < NOT_AGAIN_FOR)) return null;
        return (checking ??= checkAll().finally(() => { checking = null; }));
    };

    return { check };
};
