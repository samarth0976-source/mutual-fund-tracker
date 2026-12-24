import { useLayoutEffect, useRef, useState } from 'react';

/** Returns a ref and that element's current width */
export const useSize = () => {
    const ref = useRef(null);
    const [width, setWidth] = useState(0);

    useLayoutEffect(() => {
        const element = ref.current;
        if (!element) return;
        const observer = new ResizeObserver(([entry]) => {
            // Zero only means the element is hidden for a moment
            if (entry.contentRect.width) setWidth(Math.round(entry.contentRect.width));
        });
        observer.observe(element);
        setWidth(Math.round(element.getBoundingClientRect().width));
        return () => observer.disconnect();
    }, []);

    return [ref, width];
};
