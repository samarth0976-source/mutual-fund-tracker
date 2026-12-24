/** A small line without axes. `points` is [[seconds, value]]. */
const Sparkline = ({ points, positive, width = 96, height = 32 }) => {
    if (!points || points.length < 2) return <span style={{ width, height }} className="block" />;
    const values = points.map(point => point[1]);
    const [low, high] = [Math.min(...values), Math.max(...values)];
    const step = width / (points.length - 1);
    const path = values.map((value, i) => `${i ? 'L' : 'M'}${(i * step).toFixed(1)},${(2 + (1 - (value - low) / (high - low || 1)) * (height - 4)).toFixed(1)}`).join('');
    return (
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" className="overflow-visible">
            <path d={path} fill="none" stroke={positive ? 'var(--success)' : 'var(--danger)'} strokeWidth="1.75" strokeLinejoin="round" pathLength="1" className="draw-line" />
        </svg>
    );
};

export default Sparkline;
