import mongoose from 'mongoose';

// Prices someone wants to be told about, above and below what they paid for a share or ETF
const tradePlanSchema = new mongoose.Schema({
    userId: { type: String, required: true, index: true },
    type: { type: String, enum: ['stock', 'etf'], required: true },
    symbol: { type: String, required: true },
    name: { type: String, required: true },
    date: { type: String, required: true },
    price: { type: Number, required: true },
    target: { type: Number, required: true },
    stop: { type: Number, required: true },
    alertedAt: { type: Date, default: null }, // When its owner was told that a price was reached
    createdAt: { type: Date, default: Date.now }
});

export default mongoose.model('TradePlan', tradePlanSchema);
