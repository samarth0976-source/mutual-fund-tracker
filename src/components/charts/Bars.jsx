import { formatNumber } from '../../utils/format';

/** Ranked shares: a name, a bar and a percentage on each row. `items` is [{ name, percent, href }]. */
export const BarList = ({ items, renderName = (item) => item.name, unit = '%' }) => {
    const largest = Math.max(...items.map(item => item.percent), 0.01);
    return (
        <ul className="space-y-3">
            {items.map(item => (
                <li key={item.key || item.name} title={`${item.name}: ${formatNumber(item.percent, 1)}${unit}`}>
                    <div className="mb-1 flex justify-between gap-4 text-sm">
                        <span className="truncate text-text">{renderName(item)}</span>
                        <span className="tabular-nums text-muted">{formatNumber(item.percent, 1)}{unit}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-fill">
                        <div className="h-full rounded-full bg-primary transition-[width] duration-700" style={{ width: `${(item.percent / largest) * 100}%` }} />
                    </div>
                </li>
            ))}
        </ul>
    );
};

/** Columns above and below zero, with a value on each. `items` is [[label, value]]. */
export const Columns = ({ items, format, height = 170 }) => {
    const values = items.map(([, value]) => value);
    const [low, high] = [Math.min(0, ...values), Math.max(0, ...values)];
    const range = high - low || 1;
    const plot = height - 48;
    return (
        <div className="flex gap-2" style={{ height }} role="list">
            {items.map(([label, value]) => {
                const size = Math.max(2, (Math.abs(value) / range) * plot);
                const zero = 20 + (high / range) * plot;
                return (
                    <div key={label} role="listitem" aria-label={`${label}: ${format(value)}`} className="group relative min-w-0 flex-1">
                        <span className="absolute inset-x-0 truncate text-center text-[11px] font-medium tabular-nums text-text" style={{ top: value >= 0 ? zero - size - 18 : zero + size + 2 }}>{format(value)}</span>
                        <span className={`absolute left-1/2 w-[70%] max-w-[44px] -translate-x-1/2 transition-opacity group-hover:opacity-80 ${value >= 0 ? 'rounded-t bg-primary' : 'rounded-b bg-danger'}`}
                            style={{ top: value >= 0 ? zero - size : zero, height: size }} />
                        <span className="absolute inset-x-0 bottom-0 truncate text-center text-[11px] text-muted">{label}</span>
                    </div>
                );
            })}
        </div>
    );
};

/** Where a value sits between a low and a high */
export const RangeBar = ({ low, high, value, format, labels }) => {
    if (![low, high, value].every(Number.isFinite) || high <= low) return null;
    const share = Math.min(100, Math.max(0, ((value - low) / (high - low)) * 100));
    return (
        <div>
            <div className="relative h-1.5 rounded-full bg-border">
                <span className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-surface bg-primary shadow" style={{ left: `${share}%` }} />
            </div>
            <div className="mt-2.5 flex justify-between text-xs text-muted">
                <span>{labels[0]}<br /><span className="font-medium tabular-nums text-text">{format(low)}</span></span>
                <span className="text-right">{labels[1]}<br /><span className="font-medium tabular-nums text-text">{format(high)}</span></span>
            </div>
        </div>
    );
};
