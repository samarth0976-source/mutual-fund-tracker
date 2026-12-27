import mongoose from 'mongoose';

// What was expected of a 5-minute candle, saved when it began. Never changed afterwards.
const niftyForecastSchema = new mongoose.Schema({
    time: { type: Number, required: true, unique: true }, // When the candle starts, in seconds
    date: { type: String, required: true },
    madeAt: { type: Date, required: true },
    from: { type: Number, required: true },
    size: { type: Number, required: true },
    closeLow: { type: Number, required: true },
    closeHigh: { type: Number, required: true },
    chance: { type: Number, default: null }
});

export default mongoose.model('NiftyForecast', niftyForecastSchema);
