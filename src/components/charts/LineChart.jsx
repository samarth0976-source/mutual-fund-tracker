import { useId, useMemo, useRef, useState } from 'react';
import { useSize } from '../../hooks/useSize';
import { formatPercent } from '../../utils/format';

const DAY = 24 * 60 * 60;
const MARGIN = { top: 12, right: 12, bottom: 26, left: 52 };

/** About `count` round numbers that cover the range */
const niceTicks = (min, max, count = 4) => {
    const rough = (max - min) / count || Math.abs(max) / count || 1;
    const power = 10 ** Math.floor(Math.log10(rough));
    const step = [1, 2, 2.5, 5, 10].map(n => n * power).find(n => n >= rough);
    const ticks = [];
    for (let value = Math.floor(min / step) * step; value < max + step; value += step) ticks.push(Number(value.toPrecision(12)));
    return ticks;
};

/** Position of the point closest in time */
const nearest = (points, time) => {
    let [low, high] = [0, points.length - 1];
    while (high - low > 1) {
        const middle = (low + high) >> 1;
        if (points[middle][0] < time) low = middle;
        else high = middle;
    }
    return time - points[low][0] < points[high][0] - time ? low : high;
};

/** Keeps long histories quick to draw. Always includes the last point. */
const thin = (points, max) => {
    const step = Math.ceil(points.length / max);
    return step <= 1 ? points : points.filter((_, i) => (points.length - 1 - i) % step === 0);
};

const timeZone = 'UTC';

const spread = (start, end, count) => Array.from({ length: count }, (_, i) => start + ((i + 0.5) / count) * (end - start));

/** Label positions: starts of years or months when those fit, otherwise evenly spread */
const timeTicks = (start, end, count) => {
    const months = (end - start) / (30.44 * DAY);
    if (months < 4) return spread(start, end, count);
    const step = [1, 2, 3, 6, 12, 24, 36, 60, 120].find(size => months / size <= count + 1) || 240;
    const first = new Date(start * 1000);
    const ticks = [];
    let month = first.getUTCFullYear() * 12 + first.getUTCMonth() + 1;
    while (month % step) month++;
    for (; ; month += step) {
        const time = Date.UTC(Math.floor(month / 12), month % 12, 1) / 1000;
        if (time > end) return ticks;
        // Leave out labels that would be cut off at the edges
        if (time - start > (end - start) * 0.03 && end - time > (end - start) * 0.03) ticks.push(time);
    }
};
const formatAxisTime = (time, span, ticks) => {
    const isYear = new Date(time * 1000).getUTCMonth() === 0;
    return new Date(time * 1000).toLocaleString('en-IN', span < 2 * DAY
        ? { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }
        : span < 120 * DAY ? { day: 'numeric', month: 'short', timeZone }
            // A January label names the year, the others only the month
            : isYear || ticks.length < 2 ? { year: 'numeric', timeZone } : { month: 'short', timeZone });
};

const formatFullTime = (time, span) => new Date(time * 1000).toLocaleString('en-IN', span < 2 * DAY
    ? { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }
    : { day: 'numeric', month: 'short', year: 'numeric', timeZone });

/**
 * Lines over time. `series` is [{ name, color, points: [[seconds, value]], dashed }], oldest point first.
 * Pointing shows the values, dragging across measures the change, and the arrow keys move along the line.
 */
const LineChart = ({ series, height = 300, format, formatAxis = format, area = false, measure = true, baseline, label, axis = true, formatTime }) => {
    const [frame, width] = useSize();
    const gradient = useId();
    const [active, setActive] = useState(null); // Seconds
    const [dragFrom, setDragFrom] = useState(null);
    const dragging = useRef(false);

    const margin = axis ? MARGIN : { top: 8, right: 4, bottom: 8, left: 4 };
    const [innerWidth, innerHeight] = [Math.max(0, width - margin.left - margin.right), height - margin.top - margin.bottom];

    const chart = useMemo(() => {
        const lines = series.filter(line => line.points.length > 1).map(line => ({ ...line, points: thin(line.points, 420) }));
        if (!lines.length || !innerWidth) return null;
        const times = lines.flatMap(line => [line.points[0][0], line.points.at(-1)[0]]);
        const [start, end] = [Math.min(...times), Math.max(...times)];
        const values = lines.flatMap(line => line.points.map(point => point[1]));
        if (baseline !== undefined) values.push(baseline);
        const ticks = niceTicks(Math.min(...values), Math.max(...values));
        const [low, high] = axis ? [ticks[0], ticks.at(-1)] : [Math.min(...values), Math.max(...values)];
        const x = (time) => margin.left + ((time - start) / (end - start || 1)) * innerWidth;
        const y = (value) => margin.top + (1 - (value - low) / (high - low || 1)) * innerHeight;
        const path = (points) => points.map(([time, value], i) => `${i ? 'L' : 'M'}${x(time).toFixed(1)},${y(value).toFixed(1)}`).join('');
        const count = Math.max(2, Math.min(6, Math.floor(innerWidth / 95)));
        return {
            lines: lines.map(line => ({ ...line, path: path(line.points) })),
            ticks, x, y, start, end,
            timeTicks: formatTime ? spread(start, end, Math.min(count, end - start)) : timeTicks(start, end, count)
        };
    }, [series, innerWidth, innerHeight, baseline, axis, margin.left, margin.top, formatTime]);

    const main = chart?.lines[0];
    const pick = (time) => chart.lines.map(line => ({ ...line, point: line.points[nearest(line.points, time)] }));
    const span = chart ? chart.end - chart.start : 0;
    const showTime = formatTime || ((time) => formatFullTime(time, span));

    const timeAt = (event) => {
        const box = event.currentTarget.getBoundingClientRect();
        const share = Math.min(1, Math.max(0, (event.clientX - box.left - margin.left) / innerWidth));
        return main.points[nearest(main.points, chart.start + share * span)][0];
    };

    const onPointerDown = (event) => {
        if (!measure || event.pointerType === 'touch') return;
        dragging.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        setDragFrom(timeAt(event));
    };
    const stopDragging = () => {
        dragging.current = false;
        setDragFrom(null);
    };
    const onKeyDown = (event) => {
        const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        if (!move) return;
        event.preventDefault();
        const current = active === null ? main.points.length - 1 : nearest(main.points, active);
        const jump = Math.max(1, Math.round(main.points.length / 60));
        setActive(main.points[Math.min(main.points.length - 1, Math.max(0, current + move * jump))][0]);
    };

    const shown = chart && active !== null ? pick(active) : null;
    const measured = shown && dragFrom !== null && dragFrom !== active
        ? { from: pick(Math.min(dragFrom, active)), to: pick(Math.max(dragFrom, active)) } : null;
    const tipLeft = shown ? Math.min(Math.max(chart.x(active), 84), width - 84) : 0;

    return (
        <div ref={frame} className="relative w-full select-none" style={{ height }}>
            {chart && (
                <svg width={width} height={height} tabIndex={0} role="img" aria-label={label}
                    className="block cursor-crosshair touch-pan-y focus:outline-none"
                    onPointerMove={(e) => setActive(timeAt(e))} onPointerDown={onPointerDown} onPointerUp={stopDragging} onPointerCancel={stopDragging}
                    onPointerLeave={() => !dragging.current && setActive(null)} onKeyDown={onKeyDown}
                    onFocus={(e) => e.currentTarget.matches(':focus-visible') && !dragging.current && setActive(main.points.at(-1)[0])} onBlur={() => setActive(null)}>
                    {area && (
                        <defs>
                            <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                                <stop offset="0%" stopColor={main.color} stopOpacity="0.22" />
                                <stop offset="100%" stopColor={main.color} stopOpacity="0" />
                            </linearGradient>
                        </defs>
                    )}
                    {axis && chart.ticks.map(tick => (
                        <g key={tick}>
                            <line x1={margin.left} x2={width - margin.right} y1={chart.y(tick)} y2={chart.y(tick)} stroke="var(--border)" />
                            <text x={margin.left - 8} y={chart.y(tick)} dy="0.32em" textAnchor="end" className="fill-muted text-[11px] tabular-nums">{formatAxis(tick)}</text>
                        </g>
                    ))}
                    {axis && chart.timeTicks.map(time => (
                        <text key={time} x={chart.x(time)} y={height - 6} textAnchor="middle" className="fill-muted text-[11px]">
                            {formatTime ? formatTime(time) : formatAxisTime(time, span, chart.timeTicks)}
                        </text>
                    ))}
                    {baseline !== undefined && <line x1={margin.left} x2={width - margin.right} y1={chart.y(baseline)} y2={chart.y(baseline)} stroke="var(--muted)" strokeWidth="1" opacity="0.6" />}

                    {measured && (
                        <rect x={chart.x(measured.from[0].point[0])} width={chart.x(measured.to[0].point[0]) - chart.x(measured.from[0].point[0])}
                            y={margin.top} height={innerHeight} fill="var(--primary)" opacity="0.12" />
                    )}

                    <g key={`${chart.start}-${chart.end}-${chart.lines.length}`}>
                        {area && <path className="fade-in" fill={`url(#${gradient})`}
                            d={`${main.path}L${chart.x(main.points.at(-1)[0])},${margin.top + innerHeight}L${chart.x(main.points[0][0])},${margin.top + innerHeight}Z`} />}
                        {chart.lines.map(line => (
                            <path key={line.name} d={line.path} fill="none" stroke={line.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"
                                pathLength={line.dashed ? undefined : 1} strokeDasharray={line.dashed ? '4 4' : undefined} className={line.dashed ? 'fade-in' : 'draw-line'} />
                        ))}
                    </g>
                    {!shown && chart.lines.map(line => (
                        <circle key={line.name} cx={chart.x(line.points.at(-1)[0])} cy={chart.y(line.points.at(-1)[1])} r="3.5" fill={line.color} stroke="var(--surface)" strokeWidth="2" />
                    ))}
                    {shown && (
                        <g pointerEvents="none">
                            <line x1={chart.x(active)} x2={chart.x(active)} y1={margin.top} y2={margin.top + innerHeight} stroke="var(--muted)" />
                            {shown.map(line => <circle key={line.name} cx={chart.x(line.point[0])} cy={chart.y(line.point[1])} r="4.5" fill={line.color} stroke="var(--surface)" strokeWidth="2" />)}
                        </g>
                    )}
                </svg>
            )}
            {shown && (
                <div className="pointer-events-none absolute top-0 z-10 min-w-[8.5rem] -translate-x-1/2 rounded-xl border border-border bg-card-bg px-3 py-2 text-xs shadow-float" style={{ left: tipLeft }}>
                    <p className="mb-1 whitespace-nowrap text-muted">{measured ? `${showTime(measured.from[0].point[0])} – ${showTime(measured.to[0].point[0])}` : showTime(active)}</p>
                    {shown.map((line, i) => (
                        <p key={line.name} className="flex items-center gap-2 whitespace-nowrap">
                            <span className="h-0.5 w-3 rounded" style={{ background: line.color }} />
                            <span className="font-semibold tabular-nums text-text">
                                {measured ? formatPercent((measured.to[i].point[1] / measured.from[i].point[1] - 1) * 100) : format(line.point[1])}
                            </span>
                            {shown.length > 1 && <span className="max-w-[11rem] truncate text-muted">{line.name}</span>}
                        </p>
                    ))}
                </div>
            )}
        </div>
    );
};

export default LineChart;
