import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useSize } from '../../hooks/useSize';
import { formatMarketCap, formatPercent, formatPrice } from '../../utils/format';
import { squarify } from '../../utils/squarify';

const FULL_COLOR_AT = 4; // Percent

const tileColor = (change) => {
    const strength = Math.min(1, Math.abs(change) / FULL_COLOR_AT);
    return `color-mix(in srgb, var(${change >= 0 ? '--success' : '--danger'}) ${Math.round(12 + strength * 58)}%, var(--card-bg))`;
};

/** Stocks as tiles, grouped by sector, sized by company value and coloured by today's change. */
const Heatmap = ({ stocks, height = 460 }) => {
    const [frame, width] = useSize();

    const sectors = useMemo(() => {
        if (!width) return [];
        const groups = Object.entries(Object.groupBy(stocks, stock => stock.sector || 'Other'))
            .map(([name, members]) => ({ name, members, value: members.reduce((sum, s) => sum + s.marketCap, 0) }));
        return squarify(groups, width, height).map(sector => ({
            ...sector,
            tiles: squarify(sector.members.map(stock => ({ ...stock, value: stock.marketCap })), sector.width - 2, sector.height - 20)
        }));
    }, [stocks, width, height]);

    return (
        <div>
            <div ref={frame} className="relative w-full" style={{ height }}>
                {sectors.map(sector => (
                    <div key={sector.name} className="absolute overflow-hidden" style={{ left: sector.x, top: sector.y, width: sector.width, height: sector.height }}>
                        <p className="h-[18px] truncate px-1 text-[11px] leading-[18px] text-muted">{sector.width > 50 && sector.name}</p>
                        <div className="relative">
                            {sector.tiles.map(tile => (
                                <Link key={tile.symbol} to={`/stock/${encodeURIComponent(tile.symbol)}`}
                                    title={`${tile.name}\n${formatPrice(tile.price)}  ${formatPercent(tile.changePercent)}\n${formatMarketCap(tile.marketCap)}`}
                                    aria-label={`${tile.name}, ${formatPercent(tile.changePercent)}`}
                                    className="absolute flex flex-col items-center justify-center overflow-hidden rounded-[5px] border border-surface text-center text-text transition hover:z-10 hover:brightness-110 hover:ring-2 hover:ring-text"
                                    style={{ left: tile.x, top: tile.y, width: tile.width, height: tile.height, background: tileColor(tile.changePercent) }}>
                                    {tile.width > 48 && tile.height > 30 && (
                                        <>
                                            <span className={`max-w-full truncate px-1 font-semibold ${tile.width > 110 && tile.height > 64 ? 'text-sm' : 'text-[11px]'}`}>{tile.symbol}</span>
                                            <span className="text-[11px] tabular-nums">{formatPercent(tile.changePercent)}</span>
                                        </>
                                    )}
                                </Link>
                            ))}
                        </div>
                    </div>
                ))}
            </div>
            <div className="mt-3 flex items-center justify-end gap-2 text-xs text-muted">
                <span>−{FULL_COLOR_AT}%</span>
                {[-4, -2, 0, 2, 4].map(change => <span key={change} className="h-3 w-7 rounded-sm" style={{ background: change ? tileColor(change) : 'var(--card-bg)', outline: '1px solid var(--border)' }} />)}
                <span>+{FULL_COLOR_AT}%</span>
            </div>
        </div>
    );
};

export default Heatmap;
