import fs from 'fs/promises';
import mongoose from 'mongoose';

const DAY_MS = 24 * 60 * 60 * 1000;
const GRACE_PERIOD_MS = DAY_MS;

/**
 * One place for every account change, whichever storage is in use.
 * With MongoDB connected, users live there; users.json is the fallback.
 */
export const createUserStore = ({ User = null, Watchlist = null, ContactMessage = null, usersFile }) => {
    const readUsers = async () => {
        try {
            return JSON.parse(await fs.readFile(usersFile, 'utf-8'));
        } catch (error) {
            // Only a missing file means "no users". Treating a read or parse error
            // the same way would overwrite every account on the next save.
            if (error.code === 'ENOENT') return [];
            throw error;
        }
    };

    // Runs file updates one at a time so concurrent requests can't lose each other's changes.
    let fileQueue = Promise.resolve();
    const updateUsers = (change) => {
        const run = fileQueue.then(async () => {
            const users = await readUsers();
            const { users: next, result } = change(users);
            if (next) await fs.writeFile(usersFile, JSON.stringify(next, null, 2));
            return result;
        });
        fileQueue = run.catch(() => { });
        return run;
    };

    const isMongoId = (id) => Boolean(User) && mongoose.isValidObjectId(id);

    const findById = async (id) => {
        if (isMongoId(id)) {
            const user = await User.findById(id);
            if (user) return user;
        }
        return (await readUsers()).find(u => u.id === id) || null;
    };

    const findFileUserByLogin = async (login) =>
        (await readUsers()).find(u => u.email.toLowerCase() === login.toLowerCase() || u.username === login) || null;

    /** Adds a user to users.json. Returns null if the email or username is taken. */
    const addFileUser = (newUser) => updateUsers((users) => {
        if (users.some(u => u.email === newUser.email || u.username === newUser.username)) {
            return { result: null };
        }
        return { users: [...users, newUser], result: newUser };
    });

    const setPassword = async (id, password) => {
        if (isMongoId(id)) {
            await User.updateOne({ _id: id }, { password });
            return;
        }
        await updateUsers((users) => ({ users: users.map(u => (u.id === id ? { ...u, password } : u)) }));
    };

    /** Deletes the user, their watchlists and messages. Returns false if there was no such user. */
    const deleteAccount = async (id) => {
        if (Watchlist) await Watchlist.deleteMany({ userId: String(id) });
        if (ContactMessage) await ContactMessage.deleteMany({ userId: String(id) });

        if (isMongoId(id) && await User.findByIdAndDelete(id)) return true;

        return updateUsers((users) => {
            const next = users.filter(u => u.id !== id);
            return next.length === users.length ? { result: false } : { users: next, result: true };
        });
    };

    /** Downgrades a user whose subscription ended more than the grace period ago. */
    const expireIfLapsed = async (user) => {
        if (!user?.isPro || !user.subscriptionExpiry) return user;
        if (Date.now() <= new Date(user.subscriptionExpiry).getTime() + GRACE_PERIOD_MS) return user;

        // Matching on the expiry we saw keeps this from undoing a renewal made meanwhile.
        if (User && user instanceof User) {
            await User.updateOne(
                { _id: user._id, subscriptionExpiry: user.subscriptionExpiry },
                { isPro: false, subscriptionExpiry: null }
            );
        } else {
            await updateUsers((users) => ({
                users: users.map(u => (u.id === user.id && u.subscriptionExpiry === user.subscriptionExpiry
                    ? { ...u, isPro: false, subscriptionExpiry: null }
                    : u))
            }));
        }
        return findById(user.id);
    };

    /**
     * Gives the user `days` of Pro for a paid order, once per order. Remaining days are kept.
     * The order is recorded in the same write as the new expiry, so repeated or simultaneous
     * calls can't add time twice. Returns the current user, or null if there is no such user.
     */
    const redeemOrder = async (id, orderId, days) => {
        if (isMongoId(id)) {
            const updated = await User.findOneAndUpdate(
                { _id: id, redeemedOrders: { $ne: orderId } },
                [{
                    $set: {
                        isPro: true,
                        subscriptionExpiry: {
                            $add: [{ $max: ['$subscriptionExpiry', '$$NOW'] }, days * DAY_MS]
                        },
                        redeemedOrders: {
                            $concatArrays: [{ $ifNull: ['$redeemedOrders', []] }, [{ $literal: orderId }]]
                        }
                    }
                }],
                { returnDocument: 'after', updatePipeline: true }
            );
            if (updated) return updated;
        } else {
            await updateUsers((users) => {
                const user = users.find(u => u.id === id);
                if (!user || user.redeemedOrders?.includes(orderId)) return {};
                const start = Math.max(Date.now(), new Date(user.subscriptionExpiry || 0).getTime());
                user.isPro = true;
                user.subscriptionExpiry = new Date(start + days * DAY_MS).toISOString();
                user.redeemedOrders = [...(user.redeemedOrders || []), orderId];
                return { users };
            });
        }
        return findById(id);
    };

    return { findById, findFileUserByLogin, addFileUser, setPassword, deleteAccount, expireIfLapsed, redeemOrder };
};

/** The account fields that are safe to send to the browser. */
export const toPublicUser = (user) => {
    const publicUser = {
        id: user.id,
        username: user.username,
        email: user.email,
        isPro: user.isPro || false
    };

    if (user.isPro && user.subscriptionExpiry) {
        const msLeft = new Date(user.subscriptionExpiry).getTime() - Date.now();
        publicUser.subscriptionExpiry = user.subscriptionExpiry;
        publicUser.daysRemaining = Math.max(0, Math.ceil(msLeft / DAY_MS));
        publicUser.isGracePeriod = msLeft < 0 && msLeft >= -GRACE_PERIOD_MS;
    }

    return publicUser;
};
