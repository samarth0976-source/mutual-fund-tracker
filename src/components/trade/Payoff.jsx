import { useMemo } from 'react';
import { limitsOf, payoffOf } from '../../../lib/desk.js';
import { useSize } from '../../hooks/useSize';
import { formatGain, formatNumber } from '../../utils/format';

const HEIGHT = 170;

/** What a set of options is worth at expiry, for each level of the index */
const Payoff = ({ positions, spot, height = HEIGHT }) => {
    const [ref, width] = useSize();
    const points = useMemo(() => payoffOf(positions, spot), [positions, spot]);
    const { best, worst, even } = useMemo(() => limitsOf(positions), [positions]);
    const values = points.map(([, value]) => value);
    const [low, high] = [Math.min(...values, 0), Math.max(...values, 0)];
    const [first, last] = [points[0][0], points.at(-1)[0]];
    const x = (level) => ((level - first) / (last - first)) * width;
    const y = (value) => 10 + ((high - value) / (high - low || 1)) * (height - 34);
    const line = points.map(([level, value], i) => `${i ? 'L' : 'M'}${x(level).toFixed(1)} ${y(value).toFixed(1)}`).join('');
    const area = `${line}L${width} ${y(0)}L0 ${y(0)}Z`;

    return (
        <div>
            <div ref={ref} style={{ height }}>
                {width > 0 && (
                    <svg width={width} height={height} role="img" aria-label="Result at expiry">
                        <defs>
                            <clipPath id="payoff-win"><rect x="0" y="0" width={width} height={y(0)} /></clipPath>
                            <clipPath id="payoff-lose"><rect x="0" y={y(0)} width={width} height={height} /></clipPath>
                        </defs>
                        {[['payoff-win', 'var(--success)'], ['payoff-lose', 'var(--danger)']].map(([id, color]) => <g key={id} clipPath={`url(#${id})`}><path d={area} fill={color} opacity="0.14" /><path d={line} fill="none" stroke={color} strokeWidth="2" /></g>)}
                        <line x1="0" x2={width} y1={y(0)} y2={y(0)} stroke="var(--border)" />
                        <line x1={x(spot)} x2={x(spot)} y1="6" y2={height - 22} stroke="var(--muted)" strokeDasharray="3 3" />
                        <text x={x(spot)} y={height - 7} fontSize="11" textAnchor="middle" fill="var(--text)">Now {formatNumber(spot, 0)}</text>
                        {[[first, 'start'], [last, 'end']].map(([level, anchor]) => <text key={level} x={x(level)} y={height - 7} fontSize="11" textAnchor={anchor} fill="var(--muted)">{formatNumber(level, 0)}</text>)}
                    </svg>
                )}
            </div>
            <dl className="mt-2 grid grid-cols-3 gap-3 text-sm">
                {[['Most you can win', best === null ? 'No limit' : formatGain(best), 'text-success'], ['Most you can lose', worst === null ? 'No limit' : formatGain(worst), 'text-danger'], [even.length > 1 ? 'Zero at' : 'Break-even', even.length ? even.map(level => formatNumber(level, 0)).join(' and ') : '—', 'text-text']].map(([label, value, tone]) => (
                    <div key={label}><dt className="text-xs text-muted">{label}</dt><dd className={`font-semibold tabular-nums ${tone}`}>{value}</dd></div>
                ))}
            </dl>
        </div>
    );
};

export default Payoff;
