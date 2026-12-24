import mongoose from 'mongoose';

// What the finder's standard lists showed in a week, so their results can be checked later.
// These are never changed or deleted, whether they did well or badly.
const finderListSchema = new mongoose.Schema({
    list: { type: String, required: true },
    date: { type: String, required: true }, // The Monday of that week, YYYY-MM-DD
    items: [{ _id: false, type: { type: String }, itemId: String, name: String, price: Number }],
    nifty: { type: Number, default: null },
    createdAt: { type: Date, default: Date.now }
});

finderListSchema.index({ list: 1, date: 1 }, { unique: true });

export default mongoose.model('FinderList', finderListSchema);
