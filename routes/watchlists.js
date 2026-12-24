import express from 'express';
import mongoose from 'mongoose';

const MAX_WATCHLISTS = 50;
const MAX_ITEMS = 500;
const TYPES = ['mf', 'stock', 'etf'];

const cleanText = (value, maxLength) =>
    (typeof value === 'string' && value.trim() ? value.trim().slice(0, maxLength) : null);

export const createWatchlistRoutes = ({ Watchlist, authenticate }) => {
    const router = express.Router();

    router.use((req, res, next) => {
        if (Watchlist) return next();
        res.status(503).json({ error: 'Watchlists need a MongoDB database' });
    }, authenticate);

    router.param('id', (req, res, next, id) => {
        if (mongoose.isValidObjectId(id)) return next();
        res.status(404).json({ error: 'Watchlist not found' });
    });

    const own = (req) => ({ _id: req.params.id, userId: String(req.user.id) });
    const reply = (res, watchlist) => (watchlist
        ? res.json({ watchlist })
        : res.status(404).json({ error: 'Watchlist not found' }));

    router.get('/', async (req, res) => {
        res.json({ watchlists: await Watchlist.find({ userId: String(req.user.id) }).sort({ createdAt: -1 }) });
    });

    router.post('/', async (req, res) => {
        const name = cleanText(req.body?.name, 60);
        if (!name) return res.status(400).json({ error: 'Watchlist name is required' });

        const userId = String(req.user.id);
        if (await Watchlist.countDocuments({ userId }) >= MAX_WATCHLISTS) {
            return res.status(400).json({ error: `You can have up to ${MAX_WATCHLISTS} watchlists` });
        }
        res.status(201).json({ watchlist: await Watchlist.create({ userId, name, items: [] }) });
    });

    router.put('/:id', async (req, res) => {
        const name = cleanText(req.body?.name, 60);
        if (!name) return res.status(400).json({ error: 'New name is required' });
        reply(res, await Watchlist.findOneAndUpdate(own(req), { name, updatedAt: new Date() }, { returnDocument: 'after' }));
    });

    router.delete('/:id', async (req, res) => {
        if (!await Watchlist.findOneAndDelete(own(req))) {
            return res.status(404).json({ error: 'Watchlist not found' });
        }
        res.json({ message: 'Watchlist deleted successfully' });
    });

    router.post('/:id/items', async (req, res) => {
        const { type } = req.body || {};
        const itemId = cleanText(String(req.body?.itemId ?? ''), 200);
        const name = cleanText(req.body?.name, 200);
        if (!TYPES.includes(type)) {
            return res.status(400).json({ error: 'Valid type (mf, stock, etf) is required' });
        }
        if (!itemId || !name) return res.status(400).json({ error: 'itemId and name are required' });

        // The conditions and the change are one step, so double clicks can't add an item twice
        const updated = await Watchlist.findOneAndUpdate(
            {
                ...own(req),
                items: { $not: { $elemMatch: { type, itemId } } },
                [`items.${MAX_ITEMS - 1}`]: { $exists: false }
            },
            { $push: { items: { type, itemId, name } }, $set: { updatedAt: new Date() } },
            { returnDocument: 'after' }
        );
        if (updated) return res.json({ watchlist: updated });

        const existing = await Watchlist.findOne(own(req));
        if (!existing) return reply(res, null);
        const full = existing.items.length >= MAX_ITEMS;
        res.status(400).json({ error: full ? 'This watchlist is full' : 'Item already in watchlist' });
    });

    router.delete('/:id/items/:itemId', async (req, res) => {
        if (!mongoose.isValidObjectId(req.params.itemId)) {
            return res.status(404).json({ error: 'Item not found in watchlist' });
        }
        const updated = await Watchlist.findOneAndUpdate(
            { ...own(req), 'items._id': req.params.itemId },
            { $pull: { items: { _id: req.params.itemId } }, $set: { updatedAt: new Date() } },
            { returnDocument: 'after' }
        );
        if (!updated) return res.status(404).json({ error: 'Item not found in watchlist' });
        res.json({ watchlist: updated });
    });

    return router;
};
