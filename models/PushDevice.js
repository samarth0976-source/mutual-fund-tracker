import mongoose from 'mongoose';

// A phone or browser that may be sent notifications. The keys only allow sending to it.
const pushDeviceSchema = new mongoose.Schema({
    userId: { type: String, required: true, index: true },
    endpoint: { type: String, required: true, unique: true },
    keys: { _id: false, p256dh: { type: String, required: true }, auth: { type: String, required: true } },
    createdAt: { type: Date, default: Date.now }
});

export default mongoose.model('PushDevice', pushDeviceSchema);
