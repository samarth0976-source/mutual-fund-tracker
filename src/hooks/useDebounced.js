import { useEffect, useState } from 'react';

/** `value`, once it has stopped changing for `delay` milliseconds */
export const useDebounced = (value, delay = 200) => {
    const [settled, setSettled] = useState(value);
    useEffect(() => {
        const timer = setTimeout(() => setSettled(value), delay);
        return () => clearTimeout(timer);
    }, [value, delay]);
    return settled;
};
