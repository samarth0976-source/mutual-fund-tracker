import mongoose from 'mongoose';

/** Real option prices of one trading day and one expiry, for practice on past days. See lib/option-days.js. */
const optionDaySchema = new mongoose.Schema({
    _id: String, // "2026-12-31:2027-01-05"
    date: { type: String, required: true, index: true },
    expiry: { type: String, required: true },
    first: { type: Number, required: true }, // The lowest strike
    // Numbered by how many 5-minute candles had closed: { spot, vix, time, prices }
    slots: Object
}, { versionKey: false });

export default mongoose.model('OptionDay', optionDaySchema);
