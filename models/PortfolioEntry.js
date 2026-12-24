import mongoose from 'mongoose';

// One purchase, sale or monthly SIP
const portfolioEntrySchema = new mongoose.Schema({
    userId: { type: String, required: true, index: true },
    type: { type: String, enum: ['mf', 'stock', 'etf'], required: true },
    itemId: { type: String, required: true },
    name: { type: String, required: true },
    kind: { type: String, enum: ['buy', 'sell', 'sip'], required: true },
    // Calendar days as YYYY-MM-DD, so time zones can't shift them
    date: { type: String, required: true },
    endDate: { type: String, default: null }, // SIPs only
    units: { type: Number, default: null }, // Purchases and sales
    price: { type: Number, default: null },
    amount: { type: Number, default: null }, // SIPs: rupees a month
    createdAt: { type: Date, default: Date.now }
});

export default mongoose.model('PortfolioEntry', portfolioEntrySchema);
