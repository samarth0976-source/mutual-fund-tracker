import { AlertCircle, RefreshCw, Star, X } from 'lucide-react';
import { useClickOutside } from '../hooks/useClickOutside';
import { formatPercent } from '../utils/format';

/** A percentage, green or red. Shows a dash when there is no value. */
export const Return = ({ value, className = '' }) => {
    const color = typeof value !== 'number' ? 'text-muted' : value >= 0 ? 'text-success' : 'text-danger';
    return <span className={`font-medium tabular-nums ${color} ${className}`}>{formatPercent(value)}</span>;
};

export const Stars = ({ rating }) => (rating ? (
    <span className="inline-flex items-center gap-1 text-warning" title={`${rating} out of 5`}>
        <span className="text-sm font-medium">{rating}</span>
        <Star className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
    </span>
) : <span className="text-sm text-muted">—</span>);

const RISK_COLORS = {
    'Very Low': 'bg-success/15 text-success',
    Low: 'bg-success/15 text-success',
    Moderate: 'bg-warning/15 text-warning',
    High: 'bg-danger/10 text-danger',
    'Very High': 'bg-danger/20 text-danger'
};

export const RiskBadge = ({ risk }) => (risk ? (
    <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap ${RISK_COLORS[risk] || 'bg-fill text-muted'}`}>
        {risk}
    </span>
) : <span className="text-sm text-muted">—</span>);

export const Initial = ({ name, className = 'w-10 h-10' }) => (
    <div className={`${className} rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center font-bold text-primary flex-shrink-0`} aria-hidden="true">
        {name?.charAt(0)}
    </div>
);

export const Spinner = ({ className = 'py-20', children }) => (
    <div className={`flex flex-col items-center justify-center gap-4 ${className}`} role="status">
        <div className="animate-spin rounded-full h-10 w-10 border-2 border-border border-t-primary" />
        <span className={children ? 'text-sm text-muted text-center' : 'sr-only'}>{children || 'Loading'}</span>
    </div>
);

export const Skeleton = ({ className }) => <div className={`animate-pulse rounded-xl bg-fill ${className}`} />;

/** Shown when data could not be loaded */
export const LoadError = ({ error, onRetry }) => (
    <div className="flex flex-col items-center gap-3 p-8 text-center" role="alert">
        <AlertCircle className="w-8 h-8 text-danger" />
        <p className="text-sm text-muted max-w-sm">{error.message}</p>
        {onRetry && (
            <button onClick={onRetry} className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline">
                <RefreshCw className="w-4 h-4" /> Try again
            </button>
        )}
    </div>
);

export const Alert = ({ children }) => (
    <div className="flex items-center gap-3 p-3 bg-danger/10 border border-danger/30 rounded-xl text-danger text-sm" role="alert">
        <AlertCircle className="w-5 h-5 flex-shrink-0" />
        <span>{children}</span>
    </div>
);

export const Modal = ({ title, onClose, children, className = 'max-w-md' }) => {
    const ref = useClickOutside(onClose);
    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[60] p-4">
            <div ref={ref} role="dialog" aria-modal="true" aria-label={title}
                className={`bg-surface border border-border rounded-2xl p-6 w-full max-h-[85vh] overflow-y-auto ${className}`}>
                <div className="flex items-center justify-between gap-4 mb-5">
                    <h2 className="text-xl font-bold text-text">{title}</h2>
                    <button onClick={onClose} aria-label="Close" className="p-1 text-muted hover:text-text transition-colors">
                        <X className="w-5 h-5" />
                    </button>
                </div>
                {children}
            </div>
        </div>
    );
};

/** A row of buttons where one is selected */
export const Tabs = ({ options, value, onChange, label }) => (
    <div className="flex flex-wrap gap-1 p-1 bg-surface rounded-xl border border-border w-fit max-w-full" role="group" aria-label={label}>
        {options.map(option => (
            <button
                key={option.value}
                onClick={() => onChange(option.value)}
                aria-pressed={option.value === value}
                className={`px-3 lg:px-4 py-2 rounded-lg text-sm font-medium transition-colors ${option.value === value
                    ? 'bg-primary text-white'
                    : 'text-muted hover:text-text hover:bg-fill'}`}
            >
                {option.label}
            </button>
        ))}
    </div>
);
