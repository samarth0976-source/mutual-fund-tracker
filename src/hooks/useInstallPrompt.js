import { useEffect, useState } from 'react';

/** Returns a function that installs the site as an app, or null when the browser doesn't offer it. */
export const useInstallPrompt = () => {
    const [prompt, setPrompt] = useState(null);

    useEffect(() => {
        const onPrompt = (event) => {
            event.preventDefault();
            setPrompt(event);
        };
        const onInstalled = () => setPrompt(null);
        window.addEventListener('beforeinstallprompt', onPrompt);
        window.addEventListener('appinstalled', onInstalled);
        return () => {
            window.removeEventListener('beforeinstallprompt', onPrompt);
            window.removeEventListener('appinstalled', onInstalled);
        };
    }, []);

    return prompt && (async () => {
        await prompt.prompt();
        setPrompt(null);
    });
};
