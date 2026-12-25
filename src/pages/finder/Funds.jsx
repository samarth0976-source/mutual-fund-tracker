import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Avatar, Chip, LoadError, Return, Section, Skeleton } from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { formatNumber, formatPrice } from '../../utils/format';
import { Compare, Freshness, Preparing, Verdict } from './parts';

const GROUPS = { shares: 'funds that own shares', mixed: 'mixed funds', bonds: 'bond and cash funds' };

const Fund = ({ fund }) => (
    <li><Link to={`/fund/${fund.code}`} className="grid grid-cols-[1.25rem_1fr_auto] items-center gap-x-3 px-4 py-3.5 transition-colors hover:bg-fill lg:grid-cols-[1.5rem_auto_1fr_90px_90px_90px_80px_auto] lg:gap-x-4 lg:px-6">
        <span className="text-sm tabular-nums text-muted">{fund.place}</span>
        <Avatar name={fund.name} className="!hidden h-10 w-10 lg:!flex" />
        <span className="min-w-0"><span className="block truncate text-sm font-medium text-text">{fund.name}</span><span className="block text-xs text-muted lg:hidden">3Y <Return value={fund.return3y} digits={1} /> a year, fell {formatNumber(fund.fall, 0)}% at worst</span><span className="hidden text-xs text-muted lg:block">Better than the average in {fund.months}% of months</span></span>
        {[['1 year', <Return key="1" value={fund.return1y} digits={1} />], ['3 years, a year', <Return key="3" value={fund.return3y} digits={1} />], ['Worst fall', <span key="f" className="text-danger">−{formatNumber(fund.fall, 0)}%</span>], ['Cost', fund.expenseRatio === null ? '—' : `${formatNumber(fund.expenseRatio)}%`]].map(([label, value]) => <span key={label} className="hidden text-right text-sm tabular-nums lg:block"><span className="block text-xs text-muted">{label}</span>{value}</span>)}
        <Verdict value={fund.verdict} />
    </Link></li>
);

const Funds = () => {
    const [chosen, setChosen] = useState('Large Cap');
    const { data, error, loading, reload } = useApi('/finder/funds', { refreshMs: 60 * 1000 });
    if (!data) return error && !loading ? <section className="card"><LoadError error={error} onRetry={reload} /></section> : <><Skeleton className="h-12" /><Skeleton className="mt-5 h-96" /></>;
    if (!data.types.length) return <Preparing progress={data.preparing} />;
    const type = data.types.find(item => item.type === chosen) || data.types[0];
    const { best, worst } = data.evidence[type.group];
    return (
        <div className="space-y-6">
            <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:flex-wrap lg:px-0" role="group" aria-label="Type of fund">
                {data.types.map(item => <Chip key={item.type} active={item === type} onClick={() => setChosen(item.type)}>{item.type}</Chip>)}
            </div>
            <Section title={`Best ${type.type} funds`} subtitle={`Out of ${type.of}, by the last year, the last three years and how steadily they did better than the others`}>
                <ol className="divide-y divide-border border-t border-border" data-testid="funds">{type.best.map(fund => <Fund key={fund.code} fund={fund} />)}</ol>
                <p className="border-t border-border bg-fill px-4 py-2 text-xs font-medium text-muted lg:px-6">Lowest ranked</p>
                <ol className="divide-y divide-border">{type.worst.map(fund => <Fund key={fund.code} fund={fund} />)}</ol>
            </Section>
            {type.type === 'Large Cap' && data.index.length > 0 && (
                <Section title="Or simply buy the index" subtitle="Most large cap funds find it hard to beat the NIFTY 50. These follow it for very little.">
                    <ul className="divide-y divide-border border-t border-border">{data.index.map(fund => <li key={fund.code}><Link to={`/fund/${fund.code}`} className="flex items-center justify-between gap-4 px-4 py-3.5 text-sm transition-colors hover:bg-fill lg:px-6"><span className="font-medium text-text">{fund.name}</span><span className="flex items-center gap-3 whitespace-nowrap text-muted">{formatNumber(fund.expenseRatio)}% a year <ChevronRight className="h-4 w-4" /></span></Link></li>)}</ul>
                </Section>
            )}
            <Section title="How this ranking has done" subtitle={`For ${GROUPS[type.group]}, every quarter from ${data.evidence.from} to ${data.evidence.to}, with funds that closed`}>
                <div className="grid gap-6 px-4 pb-4 md:grid-cols-2 lg:gap-12 lg:px-6">
                    {[['year', 'Did better than most of their type in the next year'], ['threeYears', 'And over the next three years']].map(([key, title]) => <Compare key={key} title={title} rows={[['Top three', best[key].beat, 'bg-success'], ['Pure chance', 50, 'bg-muted/50'], ['Bottom three', worst[key].beat, 'bg-danger']]} />)}
                </div>
                <p className="px-4 pb-5 text-sm leading-relaxed text-muted lg:px-6">The top three earned {formatNumber(best.year.extra, 1)}% more than the average fund of their type in the next year, and the bottom three {formatNumber(Math.abs(worst.year.extra), 1)}% less. The type you choose matters far more than the fund, so start with <Link to="/finder" className="link">your plan</Link>.</p>
            </Section>
            <Section title="ETFs" subtitle="The cheapest of each kind that trades enough to be sold easily. Needs a demat account.">
                <ul className="grid gap-px bg-border sm:grid-cols-2 lg:grid-cols-3">{data.etfs.map(etf => (
                    <li key={etf.symbol} className="bg-surface"><Link to={`/stock/${encodeURIComponent(etf.symbol)}`} className="flex items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-fill lg:px-6">
                        <span className="min-w-0"><span className="block truncate text-sm font-medium text-text">{etf.kind}</span><span className="block truncate text-xs text-muted">{etf.symbol}{etf.expenseRatio !== null && `, ${formatNumber(etf.expenseRatio)}% a year`}</span></span>
                        <span className="text-right text-sm tabular-nums"><span className="block font-medium">{formatPrice(etf.price)}</span><span className="text-xs text-muted">1Y <Return value={etf.return1y} digits={1} /></span></span>
                    </Link></li>
                ))}</ul>
            </Section>
            <Freshness data={data} />
        </div>
    );
};

export default Funds;
