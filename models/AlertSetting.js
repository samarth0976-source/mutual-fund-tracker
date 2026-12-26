import mongoose from 'mongoose';

// Which alerts someone wants. Without one, all of them.
const alertSettingSchema = new mongoose.Schema({
    userId: { type: String, required: true, unique: true },
    prices: { type: Boolean, default: true },
    ratings: { type: Boolean, default: true },
    ipos: { type: Boolean, default: true }
});

export default mongoose.model('AlertSetting', alertSettingSchema);
