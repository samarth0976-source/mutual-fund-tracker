import { Activity, RefreshCw } from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { formatNumber, formatUpdated } from '../utils/format';
import { LoadError, Return, Skeleton } from './ui';

const MarketIndices = () => {
    const { data, error, loading, reload } = useApi('/market/indices', { refreshMs: 60 * 1000 });

    return (
        <section aria-label="Market indices">
            <div className="flex items-center justify-between mb-3 lg:mb-4">
                <div className="flex items-center gap-3">
                    <div className="p-2 rounded-xl bg-primary/10 border border-primary/20"><Activity className="w-5 h-5 text-primary" /></div>
                    <div>
                        <h2 className="text-base lg:text-lg font-semibold text-text">Market</h2>
                        {data && (
                            <p className="text-xs text-muted">
                                {error ? 'Could not refresh. ' : ''}Prices up to 15 min delayed • {formatUpdated(data.updatedAt)}
                            </p>
                        )}
                    </div>
                </div>
                <button onClick={reload} disabled={loading} aria-label="Refresh market" className="p-2 rounded-xl text-muted hover:text-text hover:bg-fill disabled:opacity-50">
                    <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                </button>
            </div>

            {!data && error && !loading && (
                <div className="bg-surface border border-border rounded-xl"><LoadError error={error} onRetry={reload} /></div>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2 lg:gap-4">
                {!data && (loading || !error) && Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-[92px]" />)}
                {data?.indices.map(index => (
                    <div key={index.ticker} className="bg-surface border border-border rounded-xl p-3 lg:p-4">
                        <p className="text-xs font-medium text-muted truncate">{index.name}</p>
                        <p className="text-base lg:text-lg font-bold text-text tabular-nums">{formatNumber(index.price)}</p>
                        <Return value={index.changePercent} className="text-xs" />
                    </div>
                ))}
            </div>
        </section>
    );
};

export default MarketIndices;
