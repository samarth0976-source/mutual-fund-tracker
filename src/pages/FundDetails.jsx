import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import AddToWatchlistButton from '../components/AddToWatchlistButton';
import AiAnalysis from '../components/AiAnalysis';
import BackButton from '../components/BackButton';
import PriceChart from '../components/PriceChart';
import { LoadError, Return, RiskBadge, Skeleton, Spinner, Stars } from '../components/ui';
import { useApi } from '../hooks/useApi';
import { formatCrore, formatDate, formatNumber, formatPrice } from '../utils/format';

const PERIODS = ['1M', '6M', '1Y', '3Y', '5Y', 'All'];
const HOLDINGS_SHOWN = 20;

const RETURNS = [
    ['1 day', 'return1d'],
    ['6 months', 'return6m'],
    ['1 year', 'return1y'],
    ['3 years (per year)', 'return3y'],
    ['5 years (per year)', 'return5y']
];

const HOLDING_RETURNS = [['1M', 'return1m'], ['1Y', 'return1y'], ['3Y', 'return3y']];

const card = 'bg-surface border border-border rounded-xl lg:rounded-2xl';

const Facts = ({ title, rows }) => (
    <section className={`${card} p-4 lg:p-6`}>
        <h2 className="text-base lg:text-lg font-bold text-text mb-3">{title}</h2>
        <dl className="divide-y divide-border">
            {rows.map(([label, value]) => (
                <div key={label} className="flex items-start justify-between gap-4 py-2 text-sm">
                    <dt className="text-muted flex-shrink-0">{label}</dt>
                    <dd className="text-text text-right">{value}</dd>
                </div>
            ))}
        </dl>
    </section>
);

const HoldingName = ({ holding, className }) => (holding.symbol ? (
    <Link to={`/stock/${encodeURIComponent(holding.symbol)}`} className={`${className} hover:text-primary hover:underline`}>{holding.name}</Link>
) : <span className={className}>{holding.name}</span>);

const Holdings = ({ fund }) => {
    const [showAll, setShowAll] = useState(false);
    const holdings = showAll ? fund.holdings : fund.holdings.slice(0, HOLDINGS_SHOWN);

    return (
        <section className={`${card} overflow-hidden`}>
            <div className="p-4 lg:p-6 border-b border-border">
                <h2 className="text-base lg:text-xl font-bold text-text">Holdings</h2>
                {fund.holdings.length > 0 && (
                    <p className="text-xs text-muted mt-1">
                        {fund.holdings.length} holdings{fund.portfolioDate ? ` • As reported on ${formatDate(fund.portfolioDate)}` : ''}
                    </p>
                )}
            </div>

            {!fund.holdings.length ? (
                <p className="p-10 text-center text-sm text-muted">Holdings aren't available for this fund{fund.holdingsUnavailable ? ' right now' : ''}.</p>
            ) : (
                <>
                    <div className="lg:hidden divide-y divide-border">
                        {holdings.map((holding, i) => (
                            <div key={i} className="px-4 py-3">
                                <div className="flex justify-between items-start gap-2 mb-1">
                                    <HoldingName holding={holding} className="text-sm font-medium text-text flex-1" />
                                    <span className="text-sm text-text tabular-nums">{formatNumber(holding.allocation)}%</span>
                                </div>
                                <div className="flex flex-wrap gap-x-3 text-xs text-muted">
                                    {holding.symbol
                                        ? HOLDING_RETURNS.map(([label, key]) => <span key={key}>{label}: <Return value={holding[key]} /></span>)
                                        : holding.type}
                                </div>
                            </div>
                        ))}
                    </div>

                    <table className="hidden lg:table w-full text-left text-sm">
                        <thead className="bg-fill text-muted">
                            <tr>
                                <th className="px-6 py-3 font-medium">Name</th>
                                <th className="px-4 py-3 font-medium">Sector</th>
                                <th className="px-4 py-3 font-medium text-right">Share</th>
                                {HOLDING_RETURNS.map(([label, key]) => <th key={key} className="px-4 py-3 font-medium text-right">{label}</th>)}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                            {holdings.map((holding, i) => (
                                <tr key={i} className="hover:bg-fill">
                                    <td className="px-6 py-3"><HoldingName holding={holding} className="font-medium text-text" /></td>
                                    <td className="px-4 py-3 text-muted">{holding.sector || holding.type || '—'}</td>
                                    <td className="px-4 py-3 text-right text-text tabular-nums">{formatNumber(holding.allocation)}%</td>
                                    {HOLDING_RETURNS.map(([, key]) => <td key={key} className="px-4 py-3 text-right"><Return value={holding[key]} /></td>)}
                                </tr>
                            ))}
                        </tbody>
                    </table>

                    {fund.holdings.length > HOLDINGS_SHOWN && (
                        <button onClick={() => setShowAll(!showAll)} className="w-full py-3 text-sm font-medium text-primary border-t border-border hover:bg-fill">
                            {showAll ? 'Show fewer' : `Show all ${fund.holdings.length} holdings`}
                        </button>
                    )}
                </>
            )}
        </section>
    );
};

const FundDetails = () => {
    const { code } = useParams();
    const { data, error, loading, reload } = useApi(`/funds/${encodeURIComponent(code)}`);
    const navs = useApi(`/funds/${encodeURIComponent(code)}/history`);

    if (!data) {
        return (
            <div className="space-y-4">
                <BackButton fallback="/market" />
                {error && !loading ? <LoadError error={error} onRetry={error.status === 404 ? null : reload} /> : <Spinner />}
            </div>
        );
    }

    const { fund } = data;
    return (
        <div className="space-y-4 lg:space-y-6">
            <BackButton fallback="/market" />
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 lg:gap-6">
                <div className="lg:col-span-2 space-y-4 lg:space-y-6 min-w-0">
                    <section className={`${card} p-4 lg:p-6`}>
                        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 mb-4">
                            <div>
                                <h1 className="text-xl lg:text-3xl font-bold text-text mb-2">{fund.name}</h1>
                                <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
                                    <span className="px-2 py-0.5 rounded bg-fill text-xs">{fund.category} • {fund.subCategory}</span>
                                    {fund.risk && <span className="inline-flex items-center gap-1.5 text-xs">Risk: <RiskBadge risk={fund.risk} /></span>}
                                    {fund.rating && <Stars rating={fund.rating} />}
                                    <AddToWatchlistButton type="mf" itemId={fund.code} name={fund.name} />
                                </div>
                            </div>
                            <div className="md:text-right flex-shrink-0">
                                <p className="text-xs text-muted">Latest NAV</p>
                                <p className="text-2xl lg:text-3xl font-bold text-text tabular-nums">{formatPrice(fund.nav)}</p>
                                <p className="text-xs text-muted"><Return value={fund.return1d} /> 1 day</p>
                            </div>
                        </div>
                        {navs.data ? <PriceChart history={navs.data.history} periods={PERIODS} label="NAV" />
                            : navs.error && !navs.loading ? <LoadError error={navs.error} onRetry={navs.reload} />
                                : <Skeleton className="h-[300px]" />}
                    </section>
                    <Holdings key={fund.code} fund={fund} />
                </div>

                <div className="space-y-4 lg:space-y-6">
                    <Facts title="Returns" rows={RETURNS.map(([label, key]) => [label, <Return key={key} value={fund[key]} />])} />
                    <Facts title="Fund details" rows={[
                        ['Fund house', fund.fundHouse || '—'],
                        ['Fund manager', fund.fundManager || '—'],
                        ['Size (AUM)', formatCrore(fund.aum)],
                        ['Expense ratio', fund.expenseRatio === null ? '—' : `${formatNumber(fund.expenseRatio)}%`],
                        ['Benchmark', fund.benchmark || '—'],
                        ['Minimum SIP', fund.minSip ? `₹${formatNumber(fund.minSip, 0)}` : '—'],
                        ['Exit load', fund.exitLoad || '—'],
                        ['Started', fund.launchDate ? formatDate(fund.launchDate) : '—']
                    ]} />
                    <AiAnalysis key={fund.code} fund={fund} />
                </div>
            </div>
            <p className="text-xs text-muted">For information only. Past returns don't guarantee future results.</p>
        </div>
    );
};

export default FundDetails;
