import { useMemo, useState } from 'react';
import { useApi } from '../hooks/useApi';
import { compareFrom } from '../utils/analytics';
import { formatDate, formatNumber, formatPercent, formatPrice } from '../utils/format';
import { changePercent, coversPeriod, slicePeriod } from '../utils/history';
import LineChart from './charts/LineChart';
import { Return, Tabs } from './ui';

/** Price over a chosen period, with the NIFTY 50 to compare if wanted. `history` is [[seconds, price]]. */
const PriceChart = ({ history, periods, name }) => {
    const available = useMemo(() => periods.filter(p => coversPeriod(history, p)), [history, periods]);
    const [selected, setSelected] = useState('1Y');
    const [comparing, setComparing] = useState(false);
    const benchmark = useApi(comparing ? '/market/benchmark' : null);
    const period = available.includes(selected) ? selected : available.at(-1);

    const points = useMemo(() => (period ? slicePeriod(history, period) : []), [history, period]);
    const compared = useMemo(() => (comparing && benchmark.data && points.length > 1
        ? compareFrom([points, benchmark.data.history], 'All') : null), [comparing, benchmark.data, points]);

    const change = changePercent(points);
    const color = change >= 0 ? 'var(--success)' : 'var(--danger)';
    const series = useMemo(() => (compared
        ? [{ name, color: 'var(--series-1)', points: compared[0] }, { name: 'NIFTY 50', color: 'var(--series-2)', points: compared[1] }]
        : [{ name, color, points }]), [compared, name, color, points]);

    if (!period) return <p className="py-16 text-center text-sm text-muted">No price history is available.</p>;

    return (
        <div>
            <div className="mb-3 flex min-h-[28px] flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-muted" data-testid="period-change">
                    <Return value={change} /> {period === 'All' ? `since ${formatDate(points[0][0] * 1000)}` : `over ${period}`}
                </p>
                {compared && (
                    <p className="flex gap-4 text-xs text-muted">
                        {series.map(line => (
                            <span key={line.name} className="flex items-center gap-1.5">
                                <span className="h-0.5 w-3.5 rounded" style={{ background: line.color }} />
                                <span className="max-w-[10rem] truncate">{line.name}</span>
                                <span className="font-semibold tabular-nums text-text">{formatPercent(line.points.at(-1)[1])}</span>
                            </span>
                        ))}
                    </p>
                )}
            </div>
            <LineChart key={compared ? 'compare' : 'price'} series={series} height={320} area={!compared} measure={!compared} baseline={compared ? 0 : undefined}
                format={compared ? formatPercent : formatPrice}
                formatAxis={(value) => (compared ? `${formatNumber(value, 0)}%` : value.toLocaleString('en-IN', { maximumFractionDigits: value < 10 ? 2 : 0 }))}
                label={`${name} over ${period}: ${formatPercent(change)}`} />
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <Tabs small label="Period" options={available.map(value => ({ value, label: value }))} value={period} onChange={setSelected} />
                <label className="flex cursor-pointer items-center gap-2 text-sm text-muted hover:text-text">
                    <input type="checkbox" checked={comparing} onChange={(e) => setComparing(e.target.checked)} className="h-4 w-4 accent-primary" />
                    Compare with NIFTY 50
                </label>
            </div>
            {benchmark.error && <p className="mt-2 text-xs text-danger">The NIFTY 50 can't be loaded right now.</p>}
            {!comparing && <p className="mt-3 hidden text-xs text-muted lg:block">Drag across the chart to measure between two dates.</p>}
        </div>
    );
};

export default PriceChart;
