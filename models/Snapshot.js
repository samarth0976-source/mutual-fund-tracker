import mongoose from 'mongoose';

// Results that take minutes to work out, kept so a restart doesn't lose them
const snapshotSchema = new mongoose.Schema({
    _id: { type: String },
    data: { type: mongoose.Schema.Types.Mixed, required: true },
    savedAt: { type: Date, default: Date.now }
}, { minimize: false });

export default mongoose.model('Snapshot', snapshotSchema);
