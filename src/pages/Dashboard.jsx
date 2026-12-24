import { useState } from 'react';
import { BarChart3, Building2, ChevronRight, Gem, PiggyBank, Star, TrendingUp } from 'lucide-react';
import { Link } from 'react-router-dom';
import MarketIndices from '../components/MarketIndices';
import { Initial, LoadError, Return, RiskBadge, Skeleton, Stars, Tabs } from '../components/ui';
import { useApi } from '../hooks/useApi';
import { formatCrore, formatPrice } from '../utils/format';

const COLLECTIONS = [
    { label: 'High Return', icon: TrendingUp, query: 'high=1' },
    { label: 'Gold & Silver', icon: Gem, query: 'cat=Commodities' },
    { label: '5 Star', icon: Star, query: 'rating=5' },
    { label: 'Large Cap', icon: Building2, query: 'cat=Equity/Large Cap' },
    { label: 'Mid Cap', icon: BarChart3, query: 'cat=Equity/Mid Cap' },
    { label: 'Small Cap', icon: PiggyBank, query: 'cat=Equity/Small Cap' }
];

const PERIODS = [
    { value: 'return6m', label: '6M' },
    { value: 'return1y', label: '1Y' },
    { value: 'return3y', label: '3Y' },
    { value: 'return5y', label: '5Y' }
];

const heading = 'text-base lg:text-lg font-semibold text-text';

const Dashboard = () => {
    const [period, setPeriod] = useState('return1y');
    const { data, error, loading, reload } = useApi(`/funds/highlights?period=${period}`);
    const failed = !data && error && !loading;
    const perYear = ['return3y', 'return5y'].includes(period);

    return (
        <div className="space-y-6 lg:space-y-8" aria-label="Dashboard" role="region">
            <MarketIndices />

            <section>
                <div className="flex items-center justify-between mb-3 lg:mb-4">
                    <h2 className={heading}>Largest equity funds</h2>
                    <Link to="/market" className="inline-flex items-center gap-1 text-primary text-sm font-medium hover:underline">
                        All funds <ChevronRight className="w-4 h-4" />
                    </Link>
                </div>
                {failed ? (
                    <div className="bg-surface border border-border rounded-xl"><LoadError error={error} onRetry={reload} /></div>
                ) : (
                    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2 lg:gap-4">
                        {!data && Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-32" />)}
                        {data?.largest.map(fund => (
                            <Link key={fund.code} to={`/fund/${fund.code}`} className="bg-surface border border-border rounded-xl p-3 lg:p-4 hover:border-primary/50 transition-colors flex flex-col">
                                <span className="text-sm font-medium text-text line-clamp-2">{fund.name}</span>
                                <span className="text-xs text-muted mt-1">{formatCrore(fund.aum)}</span>
                                <span className="mt-auto pt-3 flex items-baseline justify-between">
                                    <Return value={fund.return1y} className="text-sm lg:text-base" />
                                    <span className="text-xs text-muted">1Y</span>
                                </span>
                            </Link>
                        ))}
                    </div>
                )}
            </section>

            <section>
                <h2 className={`${heading} mb-3 lg:mb-4`}>Collections</h2>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 lg:gap-4">
                    {COLLECTIONS.map(({ label, icon: Icon, query }) => (
                        <Link key={label} to={`/market?${encodeURI(query)}`} className="flex flex-col items-center gap-2 p-3 lg:p-4 bg-surface border border-border rounded-xl hover:border-primary/50 transition-colors group text-center">
                            <span className="p-3 bg-accent/10 rounded-xl text-accent group-hover:scale-110 transition-transform"><Icon className="w-5 h-5 lg:w-6 lg:h-6" /></span>
                            <span className="text-xs lg:text-sm text-muted group-hover:text-text">{label}</span>
                        </Link>
                    ))}
                </div>
            </section>

            {!failed && (
                <section className="bg-surface border border-border rounded-xl lg:rounded-2xl overflow-hidden">
                    <div className="p-4 lg:p-6 border-b border-border flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h2 className={heading}>Top performing funds</h2>
                            <p className="text-xs text-muted">
                                Highest {perYear ? 'yearly ' : ''}return{data ? ` out of ${data.totalFunds.toLocaleString('en-IN')} funds` : ''}
                            </p>
                        </div>
                        <Tabs label="Period" options={PERIODS} value={period} onChange={setPeriod} />
                    </div>
                    <div className="divide-y divide-border">
                        {!data && Array.from({ length: 5 }, (_, i) => <div key={i} className="p-3"><Skeleton className="h-10" /></div>)}
                        {data?.top.map(fund => (
                            <Link key={fund.code} to={`/fund/${fund.code}`} className="flex items-center gap-3 lg:gap-6 px-4 lg:px-6 py-3 hover:bg-fill transition-colors">
                                <Initial name={fund.name} />
                                <span className="flex-1 min-w-0">
                                    <span className="block text-sm font-medium text-text truncate">{fund.name}</span>
                                    <span className="block text-xs text-muted">{fund.category} • {fund.subCategory}</span>
                                </span>
                                <span className="hidden lg:block w-24"><RiskBadge risk={fund.risk} /></span>
                                <span className="hidden sm:block w-10"><Stars rating={fund.rating} /></span>
                                <span className="hidden md:block w-28 text-right text-sm text-text tabular-nums">{formatPrice(fund.nav)}</span>
                                <span className="w-20 text-right"><Return value={fund[period]} className="text-sm" /></span>
                            </Link>
                        ))}
                    </div>
                </section>
            )}
            <p className="text-xs text-muted">Direct growth plans. Past returns don't guarantee future results.</p>
        </div>
    );
};

export default Dashboard;
