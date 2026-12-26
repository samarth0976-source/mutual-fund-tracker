import { api } from '../services/api';

export const canNotify = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** iPhones only allow notifications for apps on the home screen */
export const needsInstall = () => /iPhone|iPad/.test(navigator.userAgent) && !canNotify();

const getRegistration = async () => (canNotify() ? await navigator.serviceWorker.getRegistration() : null);

/** This browser's subscription, or null when notifications are off */
export const getDevice = async () => (await (await getRegistration())?.pushManager.getSubscription()) ?? null;

const toBytes = (base64) => Uint8Array.from(atob(base64.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));

/** Asks for permission and signs this browser up. Throws an error that can be shown. */
export const turnOn = async () => {
    // Must be asked right after the click, before anything else
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') throw new Error("Notifications are blocked for this site. Allow them in your browser's settings, then try again");
    const registration = await getRegistration();
    if (!registration) throw new Error('Reload the page and try again');
    const { key } = await api('/alerts/key');
    let device;
    try {
        device = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(key) });
    } catch {
        throw new Error("This browser couldn't turn notifications on. Try Chrome, Edge, Firefox or Safari");
    }
    const { endpoint, keys } = device.toJSON();
    try {
        await api('/alerts/devices', { method: 'POST', body: { endpoint, keys } });
    } catch (error) {
        await device.unsubscribe();
        throw error;
    }
};

export const turnOff = async () => {
    const device = await getDevice();
    if (!device) return;
    // Even if the server can't be reached, this browser won't show anything any more
    await Promise.allSettled([api('/alerts/devices', { method: 'DELETE', body: { endpoint: device.endpoint } }), device.unsubscribe()]);
};
