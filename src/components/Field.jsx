import { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

/** A labelled text box. Passwords get a button to show them. Other props go to the input. */
const Field = ({ label, hint, multiline = false, type = 'text', ...props }) => {
    const id = useId();
    const [visible, setVisible] = useState(false);
    const isPassword = type === 'password';
    const Icon = visible ? EyeOff : Eye;

    return (
        <div>
            <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-text">{label}</label>
            <div className="relative">
                {multiline
                    ? <textarea id={id} required {...props} className="field" />
                    : <input id={id} required type={isPassword && visible ? 'text' : type} {...props} className={`field ${isPassword ? 'pr-12' : ''}`} />}
                {isPassword && (
                    <button type="button" onClick={() => setVisible(!visible)} aria-label={visible ? 'Hide' : 'Show'} className="absolute right-1.5 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-muted hover:text-text">
                        <Icon className="h-4 w-4" />
                    </button>
                )}
            </div>
            {hint && <p className="mt-1.5 text-xs text-muted">{hint}</p>}
        </div>
    );
};

export default Field;
