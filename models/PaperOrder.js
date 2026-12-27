import mongoose from 'mongoose';

// An order with play money, at the real price of that moment
const paperOrderSchema = new mongoose.Schema({
    userId: { type: String, required: true, index: true },
    contract: { type: String, required: true },
    kind: { type: String, enum: ['CE', 'PE'], required: true },
    strike: { type: Number, required: true },
    expiry: { type: String, required: true },
    side: { type: String, enum: ['buy', 'sell'], required: true },
    units: { type: Number, required: true },
    price: { type: Number, required: true },
    charges: { type: Number, required: true },
    isExpiry: { type: Boolean, default: false }, // Closed by the contract ending
    createdAt: { type: Date, default: Date.now }
});

export default mongoose.model('PaperOrder', paperOrderSchema);
