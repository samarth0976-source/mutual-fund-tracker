import mongoose from 'mongoose';

/** One finished practice day in the Trade lab, as the browser describes it. See src/utils/replay.js. */
const tradeSessionSchema = new mongoose.Schema({
    userId: { type: String, required: true },
    id: { type: String, required: true }, // Made by the browser, so sending it twice does no harm
    at: { type: Number, required: true }, // When it was played
    date: { type: String, required: true }, // The day that was lived through
    gain: { type: Number, required: true },
    charges: { type: Number, default: 0 },
    orders: { type: Number, default: 0 },
    calls: { _id: false, right: Number, total: Number },
    trades: [{
        _id: false,
        legs: [{ _id: false, side: String, kind: { type: String }, strike: Number, units: Number }],
        opened: Number, closed: Number, // Minutes after midnight
        paid: Number, gain: Number, charges: Number, peak: Number,
        stop: Boolean, target: Boolean, reason: String
    }]
}, { versionKey: false });

tradeSessionSchema.index({ userId: 1, id: 1 }, { unique: true });

export default mongoose.model('TradeSession', tradeSessionSchema);
