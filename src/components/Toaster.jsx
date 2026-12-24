import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { onToast } from '../utils/toast';

const SHOWN_MS = 3000;

const Toaster = () => {
    const [message, setMessage] = useState(null);

    useEffect(() => {
        let timer;
        const stop = onToast((next) => {
            clearTimeout(timer);
            setMessage(next);
            timer = setTimeout(() => setMessage(null), SHOWN_MS);
        });
        return () => {
            clearTimeout(timer);
            stop();
        };
    }, []);

    return (
        <div role="status" className="pointer-events-none fixed inset-x-0 bottom-24 z-[70] flex justify-center px-4 lg:bottom-8">
            {message && (
                <p key={message} className="pop-in flex items-center gap-2 rounded-full bg-ink px-5 py-3 text-sm font-medium text-on-ink shadow-float">
                    <Check className="h-4 w-4" /> {message}
                </p>
            )}
        </div>
    );
};

export default Toaster;
