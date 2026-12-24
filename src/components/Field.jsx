import { useId } from 'react';

/** A labelled text box. Other props go to the input. */
const Field = ({ label, icon: Icon, multiline = false, ...props }) => {
    const id = useId();
    const Input = multiline ? 'textarea' : 'input';
    return (
        <div className="space-y-2">
            <label htmlFor={id} className="text-sm font-medium text-muted">{label}</label>
            <div className="relative group">
                {Icon && <Icon className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted group-focus-within:text-primary" />}
                <Input id={id} required {...props}
                    className={`w-full bg-background border border-border rounded-xl py-3 pr-4 text-text placeholder:text-muted/60 focus:outline-none focus:border-primary ${Icon ? 'pl-12' : 'pl-4'}`} />
            </div>
        </div>
    );
};

export default Field;
