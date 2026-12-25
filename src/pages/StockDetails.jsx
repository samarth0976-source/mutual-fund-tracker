import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import AddToWatchlistButton from '../components/AddToWatchlistButton';
import BackButton from '../components/BackButton';
import { Columns, RangeBar } from '../components/charts/Bars';
import PlanTester from '../components/PlanTester';
import PriceChart from '../components/PriceChart';
import { ShareRating } from '../components/Ratings';
import { Avatar, Badge, Facts, LoadError, Masonry, Return, Section, Skeleton, Spinner, Tabs } from '../components/ui';
import { useApi } from '../hooks/useApi';
import { useTitle } from '../hooks/useTitle';
import { formatMarketCap, formatNumber, formatPrice } from '../utils/format';
import { changePercent, coversPeriod, slicePeriod } from '../utils/history';

const PERIODS = ['1W', '1M', '3M', '6M', '1Y', '3Y', '5Y', '10Y'];
const OWNERS = [['promoters', 'Promoters', 1], ['fii', 'Foreign institutions', 2], ['dii', 'Indian institutions', 3], ['public', 'Public', 4]];

const ratio = (value, digits = 2) => (typeof value === 'number' ? formatNumber(value, digits) : '—');
const percent = (value) => (typeof value === 'number' ? `${formatNumber(value)}%` : '—');

const Financials = ({ financials }) => {
    const [title, setTitle] = useState(financials[0].title);
    const [span, setSpan] = useState('yearly');
    const statement = financials.find(f => f.title === title);
    const shown = statement[span].length ? span : 'yearly';
    return (
        <Section title="Results" subtitle="In crore rupees, for the whole group where reported"
            action={statement.quarterly.length > 0 && <Tabs small label="Results every" value={shown} onChange={setSpan} options={[{ value: 'yearly', label: 'Yearly' }, { value: 'quarterly', label: 'Quarterly' }]} />}>
            <div className="px-4 pb-5 lg:px-6">
                <Tabs small label="Result" value={title} onChange={setTitle} options={financials.map(f => ({ value: f.title, label: f.title }))} />
                <div className="mt-5"><Columns items={statement[shown]} format={(value) => formatNumber(value, 0)} height={200} /></div>
            </div>
        </Section>
    );
};

const Shareholding = ({ shareholding }) => {
    const [quarter, setQuarter] = useState(shareholding[0].quarter);
    const current = shareholding.find(s => s.quarter === quarter);
    const owners = OWNERS.map(([key, name, slot]) => ({ name, slot, percent: current[key] || 0 }));
    return (
        <Section title="Who owns it" action={<Tabs small label="Quarter" value={quarter} onChange={setQuarter} options={shareholding.slice(0, 4).map(s => ({ value: s.quarter, label: s.quarter }))} />}>
            <div className="px-4 pb-5 lg:px-6">
                <div className="flex h-8 gap-0.5 overflow-hidden rounded-lg">
                    {owners.filter(o => o.percent > 0.2).map(o => <span key={o.name} title={`${o.name}: ${percent(o.percent)}`} className="transition-[width] duration-500" style={{ width: `${o.percent}%`, background: `var(--series-${o.slot})` }} />)}
                </div>
                <ul className="mt-4 grid gap-x-8 gap-y-2 sm:grid-cols-2">
                    {owners.map(o => (
                        <li key={o.name} className="flex items-center gap-2 text-sm"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: `var(--series-${o.slot})` }} /><span className="text-muted">{o.name}</span><span className="ml-auto font-medium tabular-nums text-text">{percent(o.percent)}</span></li>
                    ))}
                </ul>
            </div>
        </Section>
    );
};

const About = ({ text }) => {
    const [open, setOpen] = useState(false);
    const long = text.length > 420;
    return (
        <>
            <p className={`whitespace-pre-line text-sm leading-relaxed text-muted ${long && !open ? 'line-clamp-5' : ''}`}>{text}</p>
            {long && <button onClick={() => setOpen(!open)} className="link mt-2 text-sm">{open ? 'Show less' : 'Read more'}</button>}
        </>
    );
};

const Company = ({ company }) => (
    <Masonry>
        {company.financials.length > 0 && <Financials financials={company.financials} />}
        {company.shareholding.length > 0 && <Shareholding shareholding={company.shareholding} />}
        {company.about && <Section title="About" subtitle={[company.industry, company.founded && `Founded ${company.founded}`].filter(Boolean).join(' • ')}><div className="px-4 pb-5 lg:px-6"><About text={company.about} /></div></Section>}
        {company.peers.length > 0 && (
            <Section title="Similar companies">
                <table className="w-full text-left text-sm">
                    <thead><tr className="border-b border-border text-xs text-muted"><th className="px-4 py-2 font-medium lg:px-6">Company</th><th className="px-2 py-2 text-right font-medium">Today</th><th className="px-2 py-2 text-right font-medium">Market cap</th><th className="px-4 py-2 text-right font-medium lg:px-6">P/E</th></tr></thead>
                    <tbody className="divide-y divide-border">
                        {company.peers.map(peer => (
                            <tr key={peer.symbol} className="hover:bg-fill">
                                <td className="px-4 py-2.5 lg:px-6"><Link to={`/stock/${encodeURIComponent(peer.symbol)}`} className="font-medium text-text hover:text-primary">{peer.name}</Link></td>
                                <td className="px-2 py-2.5 text-right"><Return value={peer.changePercent} /></td>
                                <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums">{formatMarketCap(peer.marketCap)}</td>
                                <td className="px-4 py-2.5 text-right tabular-nums lg:px-6">{ratio(peer.pe, 1)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </Section>
        )}
    </Masonry>
);

const StockDetails = () => {
    const { name } = useParams();
    const { data, error, loading, reload } = useApi(`/market/security?name=${encodeURIComponent(name)}`);
    const security = data?.security;
    const isEtf = security?.type === 'etf';
    const company = useApi(security && !isEtf ? `/market/company?symbol=${encodeURIComponent(security.symbol)}` : null);
    useTitle(security && `${security.name} ${isEtf ? 'price' : 'share price'}`, security && `${security.name} (${security.exchange}: ${security.symbol}) live price, chart and returns${isEtf ? ', cost and what it invests in' : ', results, key ratios and shareholding'}. Try a target and stop-loss on its past prices.`);

    // From the same prices as the chart, so the two always agree
    const stats = useMemo(() => {
        const history = security?.history || [];
        const over = (period) => (coversPeriod(history, period) ? slicePeriod(history, period) : []);
        const year = over('1Y').map(([, price]) => price);
        return {
            high: year.length ? Math.max(...year, security.price) : null,
            low: year.length ? Math.min(...year, security.price) : null,
            returns: [['1 month', '1M'], ['1 year', '1Y'], ['3 years, total', '3Y'], ['5 years, total', '5Y']].map(([label, period]) => [label, <Return key={period} value={changePercent(over(period))} />])
        };
    }, [security]);

    if (!security) {
        return (
            <div className="space-y-4">
                <BackButton fallback="/stocks" />
                {error && !loading
                    ? <LoadError error={error.status === 404 ? new Error(`We couldn't find "${name}" on NSE or BSE.`) : error} onRetry={error.status === 404 ? null : reload} />
                    : <Spinner />}
            </div>
        );
    }

    const facts = isEtf ? [
        ['Invests in', security.focus || security.assetClass || '—'],
        ['Expense ratio', percent(security.expenseRatio)]
    ] : [
        ['Market cap', formatMarketCap(security.marketCap)],
        ['P/E ratio', ratio(security.pe)],
        ...(company.data?.company.industryPe ? [['Industry P/E', company.data.company.industryPe]] : []),
        ['P/B ratio', ratio(security.pb)],
        ['Return on equity', percent(security.roe)],
        ['Debt to equity', ratio(security.debtToEquity)],
        ['Dividend yield', percent(security.dividendYield)]
    ];

    return (
        <div className="space-y-5 lg:space-y-6">
            <BackButton fallback="/stocks" />
            <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
                <div className="flex gap-4">
                    <Avatar name={security.name} className="h-14 w-14 text-lg" />
                    <div>
                        <h1 className="font-display text-2xl font-semibold leading-tight tracking-tight lg:text-4xl">{security.name}</h1>
                        <div className="mt-2 flex flex-wrap items-center gap-2"><Badge>{security.exchange}: {security.symbol}</Badge>{security.sector && <Badge>{security.sector}</Badge>}{isEtf && <Badge tone="primary">ETF</Badge>}</div>
                    </div>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Link to={`/portfolio?add=${security.type}:${encodeURIComponent(security.symbol)}`} className="button-main"><Plus className="h-4 w-4" /> Add to portfolio</Link>
                    <AddToWatchlistButton type={security.type} itemId={security.symbol} name={security.name} />
                </div>
            </div>

            <div className="grid items-start gap-5 lg:grid-cols-[1fr_340px] lg:gap-6">
                <section className="card min-w-0 p-4 lg:p-6" aria-label="Price">
                    <div className="mb-3 flex items-baseline gap-3">
                        <p className="text-3xl font-semibold tracking-tight">{formatPrice(security.price)}</p>
                        <p className="text-sm text-muted"><Return value={security.changePercent} /> today</p>
                    </div>
                    <PriceChart history={security.history} periods={PERIODS} name={security.name} />
                </section>
                <Section title="Key facts">
                    <div className="px-4 pb-4 lg:px-6">
                        {stats.high !== null && <div className="mb-3 mt-2"><RangeBar low={stats.low} high={stats.high} value={security.price} format={formatPrice} labels={['1 year low', '1 year high']} /></div>}
                        <Facts rows={[...facts, ...stats.returns]} />
                    </div>
                </Section>
            </div>

            {!isEtf && <ShareRating key={security.symbol} symbol={security.symbol} />}
            <Section title="Try a target and stop-loss" subtitle={`On ${security.name}'s own past daily prices`}>
                <div className="px-4 pb-6 pt-1 lg:px-6"><PlanTester key={security.symbol} symbol={security.symbol} /></div>
            </Section>
            {company.data && <Company key={security.symbol} company={company.data.company} />}
            {!isEtf && !company.data && company.loading && <div className="grid gap-5 lg:grid-cols-2"><Skeleton className="h-72" /><Skeleton className="h-72" /></div>}
        </div>
    );
};

export default StockDetails;
