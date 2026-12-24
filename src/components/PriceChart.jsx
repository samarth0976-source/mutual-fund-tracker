import { useId, useMemo, useState } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatDate, formatPrice } from '../utils/format';
import { changePercent, coversPeriod, slicePeriod } from '../utils/history';
import { Return } from './ui';

const MAX_POINTS = 500;

/** Keeps long histories quick to draw. Always includes the last point. */
const thin = (points) => {
    const step = Math.ceil(points.length / MAX_POINTS);
    return step <= 1 ? points : points.filter((_, i) => (points.length - 1 - i) % step === 0);
};

const PriceChart = ({ history, periods, label }) => {
    const gradientId = useId();
    const available = useMemo(() => periods.filter(p => coversPeriod(history, p)), [history, periods]);
    const [selected, setSelected] = useState('1Y');
    const period = available.includes(selected) ? selected : available.at(-1);

    const points = useMemo(() => (period ? slicePeriod(history, period) : []), [history, period]);
    const data = useMemo(() => thin(points).map(([time, value]) => ({ time, value })), [points]);

    if (!period) {
        return <p className="py-16 text-center text-sm text-muted">No price history is available.</p>;
    }

    const change = changePercent(points);
    const color = change >= 0 ? 'var(--success)' : 'var(--danger)';
    const longPeriod = points.at(-1)[0] - points[0][0] > 400 * 24 * 60 * 60;
    const formatTick = (time) => new Date(time * 1000).toLocaleDateString('en-IN', longPeriod
        ? { month: 'short', year: '2-digit', timeZone: 'UTC' }
        : { day: 'numeric', month: 'short', timeZone: 'UTC' });

    return (
        <div>
            <p className="text-sm text-muted" data-testid="period-change">
                <Return value={change} /> {period === 'All' ? `since ${formatDate(points[0][0] * 1000)}` : `over ${period}`}
            </p>
            <div className="h-[220px] lg:h-[350px] w-full mt-4">
                <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height: 300 }}>
                    <AreaChart data={data} margin={{ top: 5, right: 5, bottom: 0, left: 0 }}>
                        <defs>
                            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor={color} stopOpacity={0.3} />
                                <stop offset="95%" stopColor={color} stopOpacity={0} />
                            </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                        <XAxis dataKey="time" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={formatTick}
                            tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={50} />
                        <YAxis tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={false} tickLine={false} width={50}
                            domain={['auto', 'auto']} tickFormatter={(value) => value.toLocaleString('en-IN', { maximumFractionDigits: 1 })} />
                        <Tooltip
                            contentStyle={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--border)', borderRadius: 8, fontSize: 12 }}
                            itemStyle={{ color: 'var(--text)' }}
                            labelStyle={{ color: 'var(--muted)' }}
                            labelFormatter={(time) => formatDate(time * 1000)}
                            formatter={(value) => [formatPrice(value), label]}
                        />
                        <Area type="monotone" dataKey="value" stroke={color} strokeWidth={2} fill={`url(#${gradientId})`} animationDuration={400} />
                    </AreaChart>
                </ResponsiveContainer>
            </div>
            <div className="flex flex-wrap gap-1.5 lg:gap-2 mt-4 pt-4 border-t border-border">
                {available.map(option => (
                    <button key={option} onClick={() => setSelected(option)} aria-pressed={option === period}
                        className={`px-3 lg:px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${option === period ? 'bg-primary text-white' : 'text-muted hover:bg-fill hover:text-text'}`}>
                        {option}
                    </button>
                ))}
            </div>
        </div>
    );
};

export default PriceChart;
