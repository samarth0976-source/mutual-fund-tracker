import { useEffect, useId, useRef } from 'react';
import { AlertCircle, RefreshCw, Search, Star, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useClickOutside } from '../hooks/useClickOutside';
import { formatPercent } from '../utils/format';

/** A percentage, green or red. Shows a dash when there is no value. */
export const Return = ({ value, className = '', digits }) => {
    const color = typeof value !== 'number' ? 'text-muted' : value >= 0 ? 'text-success' : 'text-danger';
    return <span className={`font-medium tabular-nums ${color} ${className}`}>{formatPercent(value, digits)}</span>;
};

export const Stars = ({ rating }) => (rating ? (
    <span className="inline-flex items-center gap-1 text-warning" title={`${rating} out of 5`}>
        <span className="text-sm font-medium tabular-nums">{rating}</span>
        <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
    </span>
) : <span className="text-sm text-muted">—</span>);

const RISKS = ['Very Low', 'Low', 'Moderate', 'High', 'Very High'];

/** Five steps, filled up to the risk level, so it doesn't depend on colour alone */
export const RiskMeter = ({ risk }) => {
    const level = RISKS.indexOf(risk) + 1;
    if (!level) return <span className="text-sm text-muted">—</span>;
    const color = level <= 2 ? 'bg-success' : level === 3 ? 'bg-warning' : 'bg-danger';
    return (
        <span className="inline-flex items-center gap-2 whitespace-nowrap text-sm text-text">
            <span className="flex items-end gap-0.5" aria-hidden="true">
                {RISKS.map((name, i) => <span key={name} style={{ height: 5 + i * 2 }} className={`w-1 rounded-sm ${i < level ? color : 'bg-border'}`} />)}
            </span>
            {risk}
        </span>
    );
};

export const Badge = ({ children, tone = 'plain' }) => (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${{
        plain: 'bg-fill text-muted', primary: 'bg-primary/15 text-primary', accent: 'bg-accent/20 text-warning', success: 'bg-success/15 text-success', danger: 'bg-danger/15 text-danger'
    }[tone]}`}>{children}</span>
);

const TILE_COLORS = ['--series-1', '--series-2', '--series-3', '--series-4', '--primary', '--accent'];

/** A coloured tile with the first letters of a name. The same name always gets the same colour. */
export const Avatar = ({ name = '', className = 'h-10 w-10 text-sm' }) => {
    const color = TILE_COLORS[[...name].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % TILE_COLORS.length];
    const initials = name.split(/\s+/).filter(word => /^[a-z0-9]/i.test(word)).slice(0, 2).map(word => word[0]).join('').toUpperCase();
    return (
        <span aria-hidden="true" className={`inline-flex flex-shrink-0 items-center justify-center rounded-xl font-semibold text-text ${className}`}
            style={{ background: `color-mix(in srgb, var(${color}) 22%, var(--surface))` }}>
            {initials}
        </span>
    );
};

export const Spinner = ({ className = 'py-20', children }) => (
    <div className={`flex flex-col items-center justify-center gap-4 ${className}`} role="status">
        <div className="h-9 w-9 animate-spin rounded-full border-2 border-border border-t-primary" />
        <span className={children ? 'text-center text-sm text-muted' : 'sr-only'}>{children || 'Loading'}</span>
    </div>
);

export const Skeleton = ({ className }) => <div className={`skeleton rounded-xl ${className}`} />;

/** Shown when data could not be loaded */
export const LoadError = ({ error, onRetry }) => (
    <div className="flex flex-col items-center gap-3 p-8 text-center" role="alert">
        <AlertCircle className="h-7 w-7 text-danger" />
        <p className="max-w-sm text-sm text-muted">{error.message}</p>
        {onRetry && <button onClick={onRetry} className="button-quiet"><RefreshCw className="h-4 w-4" /> Try again</button>}
    </div>
);

export const Alert = ({ children }) => (
    <div className="flex items-center gap-3 rounded-xl border border-danger/30 bg-danger/10 p-3 text-sm text-danger" role="alert">
        <AlertCircle className="h-5 w-5 flex-shrink-0" />
        <span>{children}</span>
    </div>
);

export const EmptyState = ({ icon: Icon, title, children, action }) => (
    <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
        <span className="mb-2 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Icon className="h-6 w-6" /></span>
        <h2 className="text-lg font-semibold text-text">{title}</h2>
        <p className="max-w-md text-sm text-muted">{children}</p>
        {action && <div className="mt-4">{action}</div>}
    </div>
);

/** A dialog in the middle of the screen, or a sheet from the bottom on phones */
export const Modal = ({ title, onClose, children, className = 'sm:max-w-md' }) => {
    const ref = useClickOutside(onClose);

    useEffect(() => {
        const [previous, opener] = [document.body.style.overflow, document.activeElement];
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = previous;
            opener?.focus?.();
        };
    }, []);

    // Outside the page, so nothing on it can cover the dialog or limit its size
    return createPortal(
        <div className="fade-in fixed inset-0 z-[60] flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4">
            <div ref={ref} role="dialog" aria-modal="true" aria-label={title}
                className={`pop-in max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl border border-border bg-surface p-5 shadow-float sm:rounded-3xl sm:p-6 ${className}`}>
                <div className="mb-5 flex items-center justify-between gap-4">
                    <h2 className="font-display text-xl font-semibold text-text">{title}</h2>
                    <button onClick={onClose} aria-label="Close" className="icon-button -mr-2"><X className="h-5 w-5" /></button>
                </div>
                {children}
            </div>
        </div>,
        document.body
    );
};

/** A row of buttons where one is selected */
export const Tabs = ({ options, value, onChange, label, small = false }) => (
    <div className="no-scrollbar -mx-1 max-w-full overflow-x-auto px-1">
        <div className="flex w-fit gap-0.5 rounded-full bg-fill p-1" role="group" aria-label={label}>
            {options.map(option => (
                <button key={option.value} type="button" onClick={() => onChange(option.value)} aria-pressed={option.value === value}
                    className={`whitespace-nowrap rounded-full font-medium transition ${small ? 'px-3 py-1 text-xs' : 'px-4 py-1.5 text-sm'} ${option.value === value
                        ? 'bg-surface text-text shadow-sm ring-1 ring-border' : 'text-muted hover:text-text'}`}>
                    {option.label}
                </button>
            ))}
        </div>
    </div>
);

/** Larger, underlined tabs for the parts of a page */
export const PageTabs = ({ options, value, onChange, label }) => {
    const ref = useRef(null);
    useEffect(() => { // Keep the chosen tab in view on narrow screens
        const tab = ref.current?.querySelector('[aria-selected="true"]');
        if (tab) ref.current.scrollLeft = tab.offsetLeft - 24;
    }, [value]);
    return (
        <div ref={ref} role="tablist" aria-label={label} className="no-scrollbar flex gap-6 overflow-x-auto border-b border-border">
            {options.map(option => (
                <button key={option.value} role="tab" aria-selected={option.value === value} onClick={() => onChange(option.value)}
                    className={`-mb-px whitespace-nowrap border-b-2 pb-3 pt-1 text-sm font-medium transition-colors ${option.value === value
                        ? 'border-text text-text' : 'border-transparent text-muted hover:text-text'}`}>
                    {option.label}
                </button>
            ))}
        </div>
    );
};

export const Chip = ({ active, onClick, children }) => (
    <button type="button" aria-pressed={active} onClick={onClick}
        className={`whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm transition ${active ? 'border-ink bg-ink text-on-ink' : 'border-border text-muted hover:border-muted/60 hover:text-text'}`}>
        {children}
    </button>
);

export const Select = ({ label, value, onChange, children }) => (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}
        className={`max-w-full cursor-pointer rounded-full border bg-surface px-3.5 py-2 text-sm transition-colors focus:outline-none ${value ? 'border-text text-text' : 'border-border text-muted hover:text-text'}`}>
        <option value="">{label}</option>
        {children}
    </select>
);

export const SearchInput = ({ label, className = '', ...props }) => (
    <div className={`relative ${className}`}>
        <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <input type="text" aria-label={label} {...props} className="field rounded-full py-2.5 pl-11 text-sm" />
    </div>
);

/** A slider with a box to type an exact number */
export const Slider = ({ label, value, onChange, min, max, step = 1, prefix = '', suffix = '' }) => {
    const id = useId();
    const clamp = (next) => Math.min(max, Math.max(min, next));
    return (
        <div>
            <div className="mb-1 flex items-center justify-between gap-3">
                <label htmlFor={id} className="text-sm text-muted">{label}</label>
                <span className="flex items-center whitespace-pre rounded-lg bg-fill px-2.5 py-1 text-sm font-semibold text-text">
                    {prefix}
                    <input type="text" inputMode="decimal" aria-label={`${label}, exact`} key={value} defaultValue={value.toLocaleString('en-IN')}
                        onBlur={(e) => {
                            const typed = Number(e.target.value.replace(/[^\d.]/g, ''));
                            if (e.target.value.trim() && !isNaN(typed)) onChange(clamp(typed));
                            else e.target.value = value.toLocaleString('en-IN');
                        }}
                        onKeyDown={(e) => e.key === 'Enter' && e.target.blur()}
                        style={{ width: `${Math.max(1.2, value.toLocaleString('en-IN').length * 0.95)}ch` }}
                        className="bg-transparent text-right tabular-nums focus:outline-none" />
                    {suffix}
                </span>
            </div>
            <input id={id} type="range" className="slider" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))}
                style={{ '--filled': `${((value - min) / (max - min)) * 100}%` }} />
        </div>
    );
};

export const Section = ({ title, subtitle, action, children, className = '' }) => (
    <section className={`card overflow-hidden ${className}`}>
        {(title || action) && (
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 pb-3 pt-4 lg:px-6 lg:pt-5">
                <div>
                    <h2 className="font-display text-lg font-semibold text-text">{title}</h2>
                    {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
                </div>
                {action}
            </div>
        )}
        {children}
    </section>
);

export const PageTitle = ({ title, children, action }) => (
    <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
            <h1 className="font-display text-3xl font-semibold tracking-tight text-text lg:text-4xl">{title}</h1>
            {children && <p className="mt-1.5 text-sm text-muted">{children}</p>}
        </div>
        {action}
    </div>
);

/** Cards in two columns without gaps between them */
export const Masonry = ({ children }) => <div className="gap-6 lg:columns-2 [&>*]:mb-5 [&>*]:break-inside-avoid lg:[&>*]:mb-6">{children}</div>;

/** Label and value pairs in a list */
export const Facts = ({ rows }) => (
    <dl className="divide-y divide-border">
        {rows.map(([label, value]) => (
            <div key={label} className="flex items-start justify-between gap-6 py-2.5 text-sm">
                <dt className="flex-shrink-0 text-muted">{label}</dt>
                <dd className="text-right font-medium tabular-nums text-text">{value}</dd>
            </div>
        ))}
    </dl>
);

/** One number with its label */
export const Stat = ({ label, children, hint }) => (
    <div>
        <p className="text-xs text-muted">{label}</p>
        <p className="mt-1 text-lg font-semibold text-text">{children}</p>
        {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </div>
);
