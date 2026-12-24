import { useMemo } from 'react';
import { useParams } from 'react-router-dom';
import AddToWatchlistButton from '../components/AddToWatchlistButton';
import BackButton from '../components/BackButton';
import PriceChart from '../components/PriceChart';
import { LoadError, Return, Spinner } from '../components/ui';
import { useApi } from '../hooks/useApi';
import { formatNumber, formatPrice } from '../utils/format';
import { changePercent, coversPeriod, slicePeriod } from '../utils/history';

const PERIODS = ['1W', '1M', '3M', '6M', '1Y', '3Y', '5Y'];

const StockDetails = () => {
    const { name } = useParams();
    const { data, error, loading, reload } = useApi(`/market/security?name=${encodeURIComponent(name)}`);
    const security = data?.security;

    // From the same prices as the chart, so the two always agree
    const stats = useMemo(() => {
        const history = security?.history || [];
        const over = (period) => (coversPeriod(history, period) ? slicePeriod(history, period) : []);
        const year = over('1Y').map(([, price]) => price);
        return {
            high: year.length ? Math.max(...year) : null,
            low: year.length ? Math.min(...year) : null,
            returns: ['1M', '1Y', '3Y'].map(period => changePercent(over(period)))
        };
    }, [security]);

    if (!security) {
        return (
            <div className="space-y-4">
                <BackButton fallback="/" />
                {error && !loading
                    ? <LoadError error={error.status === 404 ? new Error(`We couldn't find "${name}" on NSE or BSE.`) : error} onRetry={error.status === 404 ? null : reload} />
                    : <Spinner />}
            </div>
        );
    }

    const isEtf = security.type === 'etf';
    const facts = [
        ['Exchange', security.exchange],
        isEtf ? ['Invests in', security.focus || security.assetClass || '—'] : ['Sector', security.sector || '—'],
        ...(isEtf ? [['Expense ratio', security.expenseRatio === null ? '—' : `${formatNumber(security.expenseRatio)}%`]] : []),
        ['Highest close, 1 year', formatPrice(stats.high)],
        ['Lowest close, 1 year', formatPrice(stats.low)],
        ['1 month', <Return key="1m" value={stats.returns[0]} />],
        ['1 year', <Return key="1y" value={stats.returns[1]} />],
        ['3 years (total)', <Return key="3y" value={stats.returns[2]} />]
    ];

    return (
        <div className="space-y-4 lg:space-y-6">
            <BackButton fallback="/" />
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 lg:gap-6">
                <section className="lg:col-span-2 bg-surface border border-border p-4 lg:p-6 rounded-xl lg:rounded-2xl min-w-0">
                    <div className="flex flex-col md:flex-row justify-between items-start gap-4 mb-4">
                        <div>
                            <h1 className="text-xl lg:text-3xl font-bold text-text mb-2">{security.name}</h1>
                            <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
                                <span className="px-2 py-0.5 rounded bg-fill text-xs">{security.exchange}: {security.symbol}</span>
                                <AddToWatchlistButton type={security.type} itemId={security.symbol} name={security.name} />
                            </div>
                        </div>
                        <div className="md:text-right flex-shrink-0">
                            <p className="text-2xl lg:text-3xl font-bold text-text tabular-nums">{formatPrice(security.price)}</p>
                            <p className="text-sm text-muted"><Return value={security.changePercent} /> today</p>
                        </div>
                    </div>
                    <PriceChart history={security.history} periods={PERIODS} label="Price" />
                </section>

                <section className="bg-surface border border-border p-4 lg:p-6 rounded-xl lg:rounded-2xl h-fit">
                    <h2 className="text-lg font-bold text-text mb-3">Key facts</h2>
                    <dl className="divide-y divide-border">
                        {facts.map(([label, value]) => (
                            <div key={label} className="flex justify-between gap-4 py-2 text-sm">
                                <dt className="text-muted">{label}</dt>
                                <dd className="text-text text-right tabular-nums">{value}</dd>
                            </div>
                        ))}
                    </dl>
                </section>
            </div>
            <p className="text-xs text-muted">Prices can be delayed by 15 minutes or more. For information only.</p>
        </div>
    );
};

export default StockDetails;
