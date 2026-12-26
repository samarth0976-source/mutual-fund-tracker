import mongoose from 'mongoose';

const KEPT_DAYS = 90;

// Something someone was told. `key` says what about, so nobody hears the same twice.
const alertSchema = new mongoose.Schema({
    userId: { type: String, required: true },
    key: { type: String, required: true },
    kind: { type: String, enum: ['prices', 'ratings', 'ipos'], required: true },
    title: { type: String, required: true },
    text: { type: String, required: true },
    path: { type: String, required: true },
    readAt: { type: Date, default: null },
    createdAt: { type: Date, default: Date.now, expires: KEPT_DAYS * 24 * 60 * 60 }
});

alertSchema.index({ userId: 1, key: 1 }, { unique: true });

export default mongoose.model('Alert', alertSchema);
