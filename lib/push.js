import { generateVAPIDKeys, sendNotification as sendPush } from 'web-push';

// Browsers give an address of their maker's service. Anything else could make the server call places it shouldn't.
const SERVICES = [/^fcm\.googleapis\.com$/, /^(updates|updates-autopush)\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];
const KEEP_TRYING = 12 * 60 * 60; // Seconds, for a phone that is off

const isKey = (value, length) => typeof value === 'string' && value.length >= length && value.length < 200 && /^[\w-]+=*$/.test(value);

/** Whether a browser's subscription can be used: { endpoint, keys: { p256dh, auth } } */
export const isDevice = ({ endpoint, keys } = {}) => {
    if (typeof endpoint !== 'string' || endpoint.length > 1000 || !URL.canParse(endpoint)) return false;
    const { protocol, hostname, port } = new URL(endpoint);
    return protocol === 'https:' && !port && SERVICES.some(service => service.test(hostname)) && isKey(keys?.p256dh, 80) && isKey(keys?.auth, 16);
};

export const createKeys = () => generateVAPIDKeys();

/**
 * Sends notifications. `getKeys` returns our { publicKey, privateKey }, and `subject` is our website,
 * so a push service can reach us. It must start with https. `PushDevice` is null without a database.
 */
export const createPush = ({ PushDevice, getKeys, subject, proxy, sendNotification = sendPush }) => {
    /** Sends { title, text, path, key } to all devices of a user. Returns how many got it. */
    const send = async (userId, { title, text, path, key }) => {
        const devices = await PushDevice.find({ userId: String(userId) }).lean();
        if (!devices.length) return 0;
        const { publicKey, privateKey } = await getKeys();
        const results = await Promise.all(devices.map(async ({ _id, endpoint, keys }) => {
            try {
                await sendNotification({ endpoint, keys }, JSON.stringify({ title, text, path, key }), {
                    vapidDetails: { subject, publicKey, privateKey }, TTL: KEEP_TRYING, timeout: 10000, ...(proxy && { proxy })
                });
                return true;
            } catch (error) {
                // The app was removed, or notifications were turned off
                if ([404, 410].includes(error.statusCode)) await PushDevice.deleteOne({ _id });
                else console.warn('Could not send a notification:', error.statusCode || error.message);
                return false;
            }
        }));
        return results.filter(Boolean).length;
    };

    return { send, getPublicKey: async () => (await getKeys()).publicKey };
};
