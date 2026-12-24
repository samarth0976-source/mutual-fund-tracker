import mongoose from 'mongoose';

// One purchase, sale, monthly SIP or dividend
const portfolioEntrySchema = new mongoose.Schema({
    userId: { type: String, required: true, index: true },
    type: { type: String, enum: ['mf', 'stock', 'etf'], required: true },
    itemId: { type: String, required: true },
    name: { type: String, required: true },
    kind: { type: String, enum: ['buy', 'sell', 'sip', 'payout'], required: true },
    // Calendar days as YYYY-MM-DD, so time zones can't shift them
    date: { type: String, required: true },
    endDate: { type: String, default: null }, // SIPs only
    units: { type: Number, default: null }, // Purchases and sales
    price: { type: Number, default: null },
    amount: { type: Number, default: null }, // SIPs: rupees a month. Dividends: rupees received
    // For entries from a statement: a scrambled code for the folio and fund they came from
    source: { type: String, default: null },
    // Fills the gap to the units held when a statement started, with an estimated price
    opening: { type: Boolean, default: false },
    balance: { type: Number, default: null }, // Those units, as printed in the statement
    createdAt: { type: Date, default: Date.now }
});

export default mongoose.model('PortfolioEntry', portfolioEntrySchema);
