import { Clock } from 'lucide-react';
import { formatNumber, formatUpdated } from '../../utils/format';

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

/** A share of one hundred, as dots */
export const HundredDots = ({ filled, label }) => (
    <div role="img" aria-label={label} className="grid w-fit grid-cols-[repeat(20,1fr)] gap-[5px]">
        {Array.from({ length: 100 }, (_, i) => <span key={i} className={`h-2.5 w-2.5 rounded-full transition-colors duration-500 ${i < filled ? 'bg-success' : 'bg-danger'}`} style={{ transitionDelay: `${i * 4}ms` }} />)}
    </div>
);

/** Shown while the first daily measurements are still running */
export const Preparing = ({ progress }) => (
    <div className="flex items-start gap-3 rounded-2xl bg-primary/10 px-5 py-4 text-sm text-text" role="status">
        <Clock className="mt-0.5 h-4 w-4 flex-shrink-0 text-primary" />
        <p>Today's prices are being measured{progress.total ? `: ${formatNumber(progress.done, 0)} of ${formatNumber(progress.total, 0)} done` : ''}. More results appear as they are ready, and this page updates by itself.</p>
    </div>
);

export const Freshness = ({ data }) => (
    <p className="text-xs text-muted">{[data.measuredAt && `Past results measured ${formatUpdated(data.measuredAt)}, renewed every day`, data.pricesAt && `Prices from ${formatUpdated(data.pricesAt)}`].filter(Boolean).join('. ')}.</p>
);
