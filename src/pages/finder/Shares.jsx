import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Avatar, Badge, LoadError, Return, Section, Skeleton } from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { formatNumber, formatPrice } from '../../utils/format';
import { Freshness, Preparing, Question } from './parts';

const STYLES = [
    { value: 'steady', title: 'Move the least', text: 'Fewer big losses, less growth' },
    { value: 'trend', title: 'Near their 52-week high', text: 'More growth, more risk' },
    { value: 'dividend', title: 'Pay dividends', text: 'Regular income' }
];

const FACTS = {
    steady: s => [`Moves ${formatNumber(s.weeklyMove, 1)}% in a week`, `fell ${formatNumber(s.fallYear, 0)}% at worst this year`],
    trend: s => [s.belowHigh < 0.05 ? 'At its 52-week high' : `${formatNumber(s.belowHigh, 1)}% below its 52-week high`, `moves ${formatNumber(s.weeklyMove, 1)}% in a week`],
    dividend: s => [`Pays ${formatNumber(s.dividendYield, 1)}% a year`, `ROE ${formatNumber(s.roe, 0)}%`]
};

const Bar = ({ label, share, tone }) => (
    <div className="grid grid-cols-[7.5rem_1fr_2.5rem] items-center gap-3 text-sm">
        <span className="text-muted">{label}</span>
        <span className="h-2.5 rounded-full bg-fill"><span className={`block h-full rounded-full ${tone}`} style={{ width: `${share}%` }} /></span>
        <span className="text-right font-semibold tabular-nums">{share}%</span>
    </div>
);

const Evidence = ({ data, style }) => {
    if (!data.evidence) {
        return (
            <Section title="Not tested" subtitle="We don't have old dividend and profit figures, so we can't say how this rule did in the past.">
                <p className="px-4 pb-5 text-sm text-muted lg:px-6">A very high dividend often means the price has fallen because the company is in trouble. Look at the results on each company's page.</p>
            </Section>
        );
    }
    const { evidence, everyone } = data;
    return (
        <Section title="How this rule has done" subtitle={`The best tenth of the 500 most traded shares, held for a year, ${data.from} to ${data.to}`}>
            <div className="grid gap-6 px-4 pb-4 sm:grid-cols-2 lg:gap-12 lg:px-6">
                <div className="space-y-2"><p className="text-sm font-medium">Were higher after a year</p><Bar label="This rule" share={evidence.year.rose} tone="bg-primary" /><Bar label="Average share" share={everyone.year.rose} tone="bg-muted/50" /></div>
                <div className="space-y-2"><p className="text-sm font-medium">Lost over 20% in a year</p><Bar label="This rule" share={evidence.year.fellHard} tone="bg-danger" /><Bar label="Average share" share={everyone.year.fellHard} tone="bg-muted/50" /></div>
            </div>
            <p className="px-4 pb-5 text-sm leading-relaxed text-muted lg:px-6">
                {style === 'steady' ? `On average they earned ${formatNumber(Math.abs(evidence.year.extra), 1)}% a year less than the others. That is the price of fewer big losses.`
                    : `On average they earned ${formatNumber(evidence.year.extra, 1)}% a year more than the others, but almost 1 in 5 still lost over 20%.`}
                {' '}Picking a single share stayed close to a coin toss: {evidence.beatMiddle} of 100 beat the middle share. Companies that were delisted are missing from the test, so the real numbers were a little worse.
            </p>
        </Section>
    );
};

const Shares = () => {
    const [style, setStyle] = useState('steady');
    const [healthy, setHealthy] = useState(false);
    const { data, error, loading, reload } = useApi(`/finder/stocks?style=${style}${healthy ? '&healthy=1' : ''}`, { refreshMs: 60 * 1000 });

    return (
        <div className="space-y-6">
            <Question title="What kind of shares?" hint="Even steady shares can lose a fifth in a bad year. If that's too much, use funds." options={STYLES} value={style} onChange={setStyle} columns="sm:grid-cols-3" />
            {!data ? (error && !loading ? <section className="card"><LoadError error={error} onRetry={reload} /></section> : <><Skeleton className="h-48" /><Skeleton className="h-80" /></>) : (
                <>
                    {data.preparing && data.matched === 0 && <Preparing progress={data.preparing} />}
                    <Evidence data={data} style={style} />
                    <Section title={`${formatNumber(data.matched, 0)} shares match`} subtitle={`Out of ${formatNumber(data.considered, 0)} measured, ${style === 'trend' ? 'by weekly closing price' : style === 'steady' ? 'the steadiest first' : 'the highest dividend first'}. At most three from one sector, prices up to 15 minutes old.`}
                        action={<label className="flex cursor-pointer items-center gap-2 text-sm text-muted hover:text-text"><input type="checkbox" checked={healthy} onChange={(e) => setHealthy(e.target.checked)} className="h-4 w-4 accent-primary" /> Only profitable, low debt</label>}>
                        {!data.stocks.length && !data.preparing && <p className="px-6 pb-8 text-center text-sm text-muted">Nothing matches right now.</p>}
                        <ul className="divide-y divide-border">
                            {data.stocks.map(stock => (
                                <li key={stock.symbol}><Link to={`/stock/${encodeURIComponent(stock.symbol)}`} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-4 px-4 py-3.5 transition-colors hover:bg-fill lg:grid-cols-[auto_1fr_auto_110px] lg:px-6">
                                    <Avatar name={stock.name} />
                                    <span className="min-w-0"><span className="block truncate text-sm font-medium text-text">{stock.name}</span><span className="block truncate text-xs text-muted">{FACTS[style](stock).join(', ')}</span></span>
                                    <span className="hidden lg:block"><Badge>{stock.sector}</Badge></span>
                                    <span className="text-right text-sm tabular-nums"><span className="block font-medium">{formatPrice(stock.price)}</span><Return value={stock.changePercent} className="text-xs" /></span>
                                </Link></li>
                            ))}
                        </ul>
                    </Section>
                    <p className="text-sm text-muted">Open a share to try a target and stop-loss on its own past prices.</p>
                    <Freshness data={data} />
                </>
            )}
        </div>
    );
};

export default Shares;
