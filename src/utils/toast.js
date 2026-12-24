const listeners = new Set();

/** Shows a short message at the bottom of the screen */
export const toast = (message) => listeners.forEach(listener => listener(message));

export const onToast = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};
