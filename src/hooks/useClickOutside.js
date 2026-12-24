import { useEffect, useRef } from 'react';

/** Returns a ref. `onClose` runs when someone clicks outside that element or presses Escape. */
export const useClickOutside = (onClose) => {
    const ref = useRef(null);

    useEffect(() => {
        const onMouseDown = (event) => !ref.current?.contains(event.target) && onClose();
        const onKeyDown = (event) => event.key === 'Escape' && onClose();
        document.addEventListener('mousedown', onMouseDown);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('mousedown', onMouseDown);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [onClose]);

    return ref;
};
