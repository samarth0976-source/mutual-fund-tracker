/* eslint-disable react-refresh/only-export-components -- a provider and its hook belong together */
import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';

const ThemeContext = createContext(null);

const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
const watchSystem = (onChange) => {
    systemDark.addEventListener('change', onChange);
    return () => systemDark.removeEventListener('change', onChange);
};

/** `choice` is what the user picked: "light", "dark" or "system". `theme` is what that means right now. */
export const ThemeProvider = ({ children }) => {
    const [choice, setChoice] = useState(() => (['light', 'dark'].includes(localStorage.getItem('theme')) ? localStorage.getItem('theme') : 'system'));
    const prefersDark = useSyncExternalStore(watchSystem, () => systemDark.matches);
    const theme = choice === 'system' ? (prefersDark ? 'dark' : 'light') : choice;

    useEffect(() => {
        localStorage.setItem('theme', choice);
        document.documentElement.classList.remove('light', 'dark');
        document.documentElement.classList.add(theme);
    }, [choice, theme]);

    return <ThemeContext.Provider value={{ theme, choice, setChoice }}>{children}</ThemeContext.Provider>;
};

export const useTheme = () => useContext(ThemeContext);
