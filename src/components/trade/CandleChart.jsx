import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';
import { useSize } from '../../hooks/useSize';
import { formatNumber } from '../../utils/format';

const MARGIN = { top: 14, right: 62, bottom: 24, left: 6 };
const MIN_SHOWN = 24;
const MAX_SHOWN = 150;

const time = (seconds) => new Date(seconds * 1000).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

const stepOf = (range) => {
    const rough = range / 5;
    const power = 10 ** Math.floor(Math.log10(rough));
    return [1, 2, 2.5, 5, 10].map(n => n * power).find(n => n >= rough);
};

const Candle = ({ candle: [, open, high, low, close], x, width, y, faded }) => {
    const color = close >= open ? 'var(--success)' : 'var(--danger)';
    const [top, bottom] = [y(Math.max(open, close)), y(Math.min(open, close))];
    return (
        <g opacity={faded ? 0.35 : 1}>
            <line x1={x} x2={x} y1={y(high)} y2={y(low)} stroke={color} strokeWidth={Math.max(1, width * 0.14)} />
            <rect x={x - width / 2} y={top} width={width} height={Math.max(1.2, bottom - top)} rx={Math.min(1.5, width / 5)} fill={color} />
        </g>
    );
};

/** Closed candles change only when a new one closes, so they aren't drawn again at every price */
const ClosedCandles = memo(({ candles, first, slot, scale, today, ranges, showRanges }) => {
    const y = (price) => scale.top + (scale.max - price) * scale.unit;
    const width = Math.max(1.5, slot * 0.66);
    return candles.map((candle, i) => {
        const x = MARGIN.left + (i + 0.5) * slot;
        const range = showRanges && ranges?.get(candle[0]);
        return (
            <g key={candle[0]}>
                {range && <rect x={x - slot / 2} y={y(range.closeHigh)} width={slot} height={Math.max(1, y(range.closeLow) - y(range.closeHigh))} fill="var(--primary)" opacity="0.1" />}
                <Candle candle={candle} x={x} width={width} y={y} faded={candle[0] < today} />
                {candle[0] === today && first + i > 0 && <line x1={x - slot / 2} x2={x - slot / 2} y1={scale.top} y2={scale.bottom} stroke="var(--border)" strokeDasharray="3 4" />}
            </g>
        );
    });
});
ClosedCandles.displayName = 'ClosedCandles';

/**
 * 5-minute candles with the forecast of the one that is forming. Drag to look back, and pinch
 * to zoom. `today` is when the day began, `lines` are [{ price, label, color }], `marks` are
 * [{ time, side }], and `ranges` maps candle times to earlier forecasts.
 */
const CandleChart = ({ candles, forming, forecast, today, price, lines = [], marks = [], ranges, height = 420 }) => {
    const [ref, width] = useSize();
    const [shown, setShown] = useState(60);
    const [back, setBack] = useState(0); // Candles hidden on the right
    const [pointer, setPointer] = useState(null);
    const [showRanges, setShowRanges] = useState(true);
    const drag = useRef(null);
    const touches = useRef(new Map());

    const plot = Math.max(0, width - MARGIN.left - MARGIN.right);
    const count = Math.min(MAX_SHOWN, Math.max(MIN_SHOWN, Math.min(shown, Math.floor(plot / 4))));
    const hidden = Math.max(0, Math.min(back, candles.length - Math.min(10, candles.length)));
    const end = candles.length - hidden;
    const start = Math.max(0, end - (count - 2));
    const visible = useMemo(() => candles.slice(start, end), [candles, start, end]);
    const slot = plot / count;

    const scale = useMemo(() => {
        const values = visible.flatMap(candle => [candle[2], candle[3]]);
        if (!hidden && forming) values.push(forming[2], forming[3]);
        if (!hidden && forecast) values.push(forecast.highest, forecast.lowest);
        if (!values.length) values.push(price - 20, price + 20);
        const [low, high] = [Math.min(...values), Math.max(...values)];
        const space = Math.max(6, (high - low) * 0.06);
        // Rounded, so the whole chart doesn't move at every price
        const grid = stepOf(high - low + space * 2) / 4;
        const [min, max] = [Math.floor((low - space) / grid) * grid, Math.ceil((high + space) / grid) * grid];
        const bottom = height - MARGIN.bottom;
        return { min, max, top: MARGIN.top, bottom, unit: (bottom - MARGIN.top) / (max - min) };
    }, [visible, forming, forecast, hidden, height, price]);
    const y = (value) => scale.top + (scale.max - value) * scale.unit;

    const zoom = useCallback((factor) => setShown(current => Math.round(Math.min(MAX_SHOWN, Math.max(MIN_SHOWN, current * factor)))), []);
    const svg = useRef(null);
    useEffect(() => {
        const node = svg.current;
        if (!node) return;
        // React can't stop the page from scrolling here
        const onWheel = (event) => {
            if (!event.ctrlKey) return; // A pinch on a touchpad. Plain scrolling moves the page.
            event.preventDefault();
            zoom(event.deltaY > 0 ? 1.12 : 0.89);
        };
        node.addEventListener('wheel', onWheel, { passive: false });
        return () => node.removeEventListener('wheel', onWheel);
    }, [zoom, width]);

    const place = (event) => {
        const box = svg.current.getBoundingClientRect();
        return { x: event.clientX - box.left, y: event.clientY - box.top };
    };
    const onDown = (event) => {
        touches.current.set(event.pointerId, event.clientX);
        if (touches.current.size === 1) drag.current = { x: event.clientX, back: hidden };
    };
    const onMove = (event) => {
        if (touches.current.has(event.pointerId)) {
            const before = [...touches.current.values()];
            touches.current.set(event.pointerId, event.clientX);
            const after = [...touches.current.values()];
            if (after.length === 2) {
                const [was, is] = [Math.abs(before[0] - before[1]), Math.abs(after[0] - after[1])];
                if (was > 10 && is > 10) zoom(was / is);
                return;
            }
            if (drag.current) setBack(Math.max(0, Math.round(drag.current.back + (event.clientX - drag.current.x) / slot)));
        }
        setPointer(place(event));
    };
    const onUp = (event) => {
        touches.current.delete(event.pointerId);
        drag.current = null;
    };

    if (!width) return <div ref={ref} style={{ height }} />;

    const grid = stepOf(scale.max - scale.min);
    const levels = [];
    for (let level = Math.ceil(scale.min / grid) * grid; level <= scale.max; level += grid) levels.push(level);
    const spot = pointer && Math.floor((pointer.x - MARGIN.left) / slot);
    const isFormingSlot = !hidden && spot === visible.length;
    const pointed = spot === null ? null : isFormingSlot ? forming : visible[spot];
    const nextX = MARGIN.left + (visible.length + 0.5) * slot;
    const labelEvery = Math.max(1, Math.ceil(84 / slot));
    const rising = forming ? forming[4] >= forming[1] : visible.length ? visible.at(-1)[4] >= visible.at(-1)[1] : true;
    const priceColor = rising ? 'var(--success)' : 'var(--danger)';
    const visibleFrom = visible[0]?.[0] ?? 0;

    return (
        <div ref={ref} className="relative select-none">
            <div className="absolute left-2 top-1 z-10 flex h-6 items-center gap-3 text-xs tabular-nums text-muted" aria-live="off">
                {pointed ? <span className="rounded bg-surface/80 px-1">{time(pointed[0])} <span className="text-text">O {formatNumber(pointed[1], 1)} H {formatNumber(pointed[2], 1)} L {formatNumber(pointed[3], 1)} C {formatNumber(pointed[4], 1)}</span></span>
                    : <span className="px-1">NIFTY 50, 5 minutes</span>}
            </div>
            <svg ref={svg} width={width} height={height} role="img" aria-label="NIFTY 50 candles of five minutes" className="block cursor-crosshair touch-pan-y"
                onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={(event) => { onUp(event); setPointer(null); }}>
                {levels.map(level => (
                    <g key={level}>
                        <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(level)} y2={y(level)} stroke="var(--border)" strokeOpacity="0.6" />
                        <text x={width - MARGIN.right + 6} y={y(level) + 4} fontSize="11" fill="var(--muted)" className="tabular-nums">{formatNumber(level, 0)}</text>
                    </g>
                ))}
                {visible.map((candle, i) => (start + i) % labelEvery === 0 && i * slot > 20 && plot - i * slot > 50 && <text key={candle[0]} x={MARGIN.left + (i + 0.5) * slot} y={height - 7} fontSize="11" textAnchor="middle" fill="var(--muted)">{time(candle[0])}</text>)}

                <ClosedCandles candles={visible} first={start} slot={slot} scale={scale} today={today} ranges={ranges} showRanges={showRanges} />

                {!hidden && forecast && (
                    <g data-testid="forecast-candle">
                        <line x1={nextX} x2={nextX} y1={y(forecast.highest)} y2={y(forecast.lowest)} stroke="var(--primary)" strokeWidth="1.5" strokeDasharray="2 3" />
                        <rect x={nextX - slot * 0.75} width={slot * 1.5} y={y(forecast.closeHigh)} height={Math.max(2, y(forecast.closeLow) - y(forecast.closeHigh))} rx="3" fill="var(--primary)" fillOpacity="0.16" stroke="var(--primary)" strokeDasharray="4 3" className="forecast-glow" />
                    </g>
                )}
                {!hidden && forming && <Candle candle={forming} x={nextX} width={Math.max(1.5, slot * 0.66)} y={y} />}

                {marks.filter(mark => mark.time >= visibleFrom).map((mark, i) => {
                    const index = visible.findIndex(candle => candle[0] === mark.time);
                    if (index < 0 && (hidden || mark.time !== forming?.[0])) return null;
                    const candle = index < 0 ? forming : visible[index];
                    const x = index < 0 ? nextX : MARGIN.left + (index + 0.5) * slot;
                    const isBuy = mark.side === 'buy';
                    const at = isBuy ? y(candle[3]) + 9 : y(candle[2]) - 9;
                    return <path key={i} d={isBuy ? `M${x} ${at - 5}l5 8h-10z` : `M${x} ${at + 5}l5 -8h-10z`} fill="var(--accent)" stroke="var(--surface)" />;
                })}

                {lines.filter(line => line.price > scale.min && line.price < scale.max).map(line => (
                    <g key={line.label}>
                        <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(line.price)} y2={y(line.price)} stroke={line.color} strokeDasharray="6 4" strokeOpacity="0.8" />
                        <text x={MARGIN.left + 4} y={y(line.price) - 4} fontSize="11" fill={line.color}>{line.label}</text>
                    </g>
                ))}

                <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(price)} y2={y(price)} stroke={priceColor} strokeDasharray="1 3" />
                <rect x={width - MARGIN.right + 1} y={y(price) - 10} width={MARGIN.right - 2} height="20" rx="4" fill={priceColor} />
                <text x={width - MARGIN.right / 2} y={y(price) + 4} fontSize="11" fontWeight="600" textAnchor="middle" fill="var(--surface)" className="tabular-nums">{formatNumber(price, 1)}</text>

                {pointer && pointer.y > scale.top && pointer.y < scale.bottom && (
                    <g pointerEvents="none">
                        <line x1={MARGIN.left} x2={width - MARGIN.right} y1={pointer.y} y2={pointer.y} stroke="var(--muted)" strokeDasharray="3 3" strokeOpacity="0.7" />
                        {spot >= 0 && spot <= visible.length && <line x1={MARGIN.left + (spot + 0.5) * slot} x2={MARGIN.left + (spot + 0.5) * slot} y1={scale.top} y2={scale.bottom} stroke="var(--muted)" strokeDasharray="3 3" strokeOpacity="0.7" />}
                        <rect x={width - MARGIN.right + 1} y={pointer.y - 9} width={MARGIN.right - 2} height="18" rx="4" fill="var(--ink)" />
                        <text x={width - MARGIN.right / 2} y={pointer.y + 4} fontSize="11" textAnchor="middle" fill="var(--on-ink)">{formatNumber(scale.max - (pointer.y - scale.top) / scale.unit, 0)}</text>
                    </g>
                )}
            </svg>
            <div className="absolute bottom-8 left-2 flex items-center gap-1">
                <button onClick={() => zoom(0.75)} aria-label="Zoom in" className="icon-button !h-8 !w-8 bg-surface/80"><ZoomIn className="h-4 w-4" /></button>
                <button onClick={() => zoom(1.33)} aria-label="Zoom out" className="icon-button !h-8 !w-8 bg-surface/80"><ZoomOut className="h-4 w-4" /></button>
                {ranges && <button onClick={() => setShowRanges(!showRanges)} aria-pressed={showRanges} className={`rounded-full bg-surface/80 px-2.5 py-1 text-xs ${showRanges ? 'text-primary' : 'text-muted'}`}>Past forecasts</button>}
                {hidden > 0 && <button onClick={() => setBack(0)} className="rounded-full bg-ink px-3 py-1 text-xs text-on-ink">Back to now</button>}
            </div>
        </div>
    );
};

export default CandleChart;
