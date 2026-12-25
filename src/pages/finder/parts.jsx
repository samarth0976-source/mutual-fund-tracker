import { Clock } from 'lucide-react';
import { formatNumber, formatUpdated } from '../../utils/format';

const VERDICTS = {
    buy: ['Buy', 'bg-success text-white dark:text-[#0b1211]'], hold: ['Hold', 'bg-fill text-text'], avoid: ['Avoid', 'bg-danger text-white dark:text-[#0b1211]'],
    add: ['Add more', 'bg-success text-white dark:text-[#0b1211]'], keep: ['Keep', 'bg-fill text-text'], review: ['Review', 'bg-danger text-white dark:text-[#0b1211]'], unrated: ['Not rated', 'bg-fill text-muted'],
    apply: ['Apply', 'bg-success text-white dark:text-[#0b1211]'], maybe: ['Maybe', 'bg-accent/30 text-text'], skip: ['Skip', 'bg-danger text-white dark:text-[#0b1211]'], wait: ['Wait', 'bg-fill text-text'], unknown: ['No verdict', 'bg-fill text-muted']
};

export const Verdict = ({ value, large = false }) => {
    const [label, tone] = VERDICTS[value];
    return <span className={`inline-flex flex-shrink-0 items-center whitespace-nowrap rounded-full font-semibold ${large ? 'px-4 py-1.5 text-base' : 'px-2.5 py-1 text-xs'} ${tone}`}>{label}</span>;
};

/** One question with answers to choose from. `options` is [{ value, title, text }]. */
export const Question = ({ title, hint, options, value, onChange, columns }) => (
    <fieldset>
        <legend className="font-display text-lg font-semibold text-text">{title}</legend>
        {hint && <p className="mt-0.5 text-sm text-muted">{hint}</p>}
        <div className={`mt-3 grid grid-cols-2 gap-2.5 ${columns}`} role="radiogroup" aria-label={title}>
            {options.map(option => (
                <button key={option.value} type="button" role="radio" aria-checked={option.value === value} onClick={() => onChange(option.value)}
                    className={`rounded-2xl border-2 px-4 py-3 text-left transition active:scale-[0.98] ${option.value === value ? 'border-primary bg-primary/10' : 'border-border bg-surface hover:border-muted/60'}`}>
                    <span className="block text-sm font-semibold text-text">{option.title}</span>
                    <span className="mt-0.5 block text-xs text-muted">{option.text}</span>
                </button>
            ))}
        </div>
    </fieldset>
);

/** Percentages side by side, on one scale. `rows` is [{ label, values: [[name, percent, colour class]] }]. */
export const Compare = ({ title, rows }) => (
    <div>
        <p className="mb-2 text-sm font-medium text-text">{title}</p>
        <div className="space-y-1.5">
            {rows.map(([label, share, tone]) => (
                <div key={label} className="grid grid-cols-[6.5rem_1fr_2.75rem] items-center gap-3 text-sm">
                    <span className="truncate text-muted">{label}</span>
                    <span className="h-2.5 rounded-full bg-fill"><span className={`block h-full rounded-full ${tone}`} style={{ width: `${Math.max(0, Math.min(100, share))}%` }} /></span>
                    <span className="text-right font-semibold tabular-nums">{Math.round(share)}%</span>
                </div>
            ))}
        </div>
    </div>
);

/** Shown while the first measurements are still running */
export const Preparing = ({ progress }) => (
    <div className="flex items-start gap-3 rounded-2xl bg-primary/10 px-5 py-4 text-sm text-text" role="status">
        <Clock className="mt-0.5 h-4 w-4 flex-shrink-0 text-primary" />
        <p>Prices and results are being measured{progress?.total ? `: ${formatNumber(progress.done, 0)} of ${formatNumber(progress.total, 0)} done` : ''}. This takes a few minutes the first time, and the page updates by itself.</p>
    </div>
);

export const Freshness = ({ data }) => (
    <p className="text-xs text-muted">{[data.measuredAt && `Worked out ${formatUpdated(data.measuredAt)}, renewed every day`, data.pricesAt && `Prices from ${formatUpdated(data.pricesAt)}`].filter(Boolean).join('. ')}.</p>
);
