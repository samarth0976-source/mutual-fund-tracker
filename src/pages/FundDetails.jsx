import { useMemo, useState } from 'react';
import { GitCompareArrows, Plus } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import AddToWatchlistButton from '../components/AddToWatchlistButton';
import AiAnalysis from '../components/AiAnalysis';
import BackButton from '../components/BackButton';
import { BarList } from '../components/charts/Bars';
import LineChart from '../components/charts/LineChart';
import PriceChart from '../components/PriceChart';
import { FundRating } from '../components/Ratings';
import TimeMachine from '../components/TimeMachine';
import { Avatar, Badge, Facts, LoadError, Masonry, PageTabs, Return, RiskMeter, Section, Skeleton, Spinner, Stars, Stat, Tabs } from '../components/ui';
import { useApi } from '../hooks/useApi';
import { useTitle } from '../hooks/useTitle';
import { calendarReturns, maxDrawdown, rollingReturns, summarizeRolling, volatility } from '../utils/analytics';
import { formatCrore, formatDate, formatNumber, formatPercent, formatPrice } from '../utils/format';

const PERIODS = ['1M', '6M', '1Y', '3Y', '5Y', '10Y', 'All'];
const HOLDINGS_SHOWN = 20;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LONG_RETURNS = [['1 year', 'return1y'], ['3 years p.a.', 'return3y'], ['5 years p.a.', 'return5y']];
const TABS = [['overview', 'Overview'], ['performance', 'Performance & risk'], ['holdings', 'Holdings'], ['timemachine', 'Time machine']].map(([value, label]) => ({ value, label }));

const cellColor = (value) => (value === null ? undefined
    : `color-mix(in srgb, var(${value >= 0 ? '--success' : '--danger'}) ${Math.round(Math.min(1, Math.abs(value) / 10) * 50 + 6)}%, transparent)`);

const MANAGERS_SHOWN = 3;

const Managers = ({ managers }) => {
    const [showAll, setShowAll] = useState(false);
    return (
        <Section title={managers.length > 1 ? 'Fund managers' : 'Fund manager'}>
            <ul className="divide-y divide-border">
                {managers.slice(0, showAll ? undefined : MANAGERS_SHOWN).map(manager => (
                    <li key={manager.name} className="flex gap-3 px-4 py-3 lg:px-6">
                        <Avatar name={manager.name} />
                        <div><p className="text-sm font-medium text-text">{manager.name}{manager.since && <span className="font-normal text-muted"> since {formatDate(manager.since)}</span>}</p>
                            <p className="mt-0.5 text-xs text-muted">{[manager.education, manager.experience].filter(Boolean).join(' ')}</p></div>
                    </li>
                ))}
            </ul>
            {managers.length > MANAGERS_SHOWN && <button onClick={() => setShowAll(!showAll)} className="w-full border-t border-border py-3 text-sm font-medium text-primary hover:bg-fill">{showAll ? 'Show fewer' : `Show all ${managers.length}`}</button>}
        </Section>
    );
};

const Overview = ({ fund }) => (
    <Masonry>
        <Section title="Against similar funds" subtitle={`${fund.subCategory} funds. Returns over a year are per year.`}>
            <table className="w-full text-sm">
                <thead><tr className="border-b border-border text-left text-xs text-muted">
                    <th className="px-4 py-2 font-medium lg:px-6">Period</th><th className="px-2 py-2 text-right font-medium">This fund</th><th className="px-2 py-2 text-right font-medium">Category</th><th className="px-4 py-2 text-right font-medium lg:px-6">Rank</th>
                </tr></thead>
                <tbody className="divide-y divide-border">
                    {LONG_RETURNS.map(([label, key]) => (
                        <tr key={key}>
                            <td className="px-4 py-3 text-muted lg:px-6">{label}</td>
                            <td className="px-2 py-3 text-right"><Return value={fund[key]} /></td>
                            <td className="px-2 py-3 text-right"><Return value={fund.categoryReturns?.[key]} /></td>
                            <td className="px-4 py-3 text-right tabular-nums text-text lg:px-6">{fund.ranks?.[key] ? `${fund.ranks[key].rank} of ${fund.ranks[key].of}` : '—'}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </Section>
        <Section title="Fund details">
            <div className="px-4 pb-3 lg:px-6"><Facts rows={[
                ['Fund house', fund.fundHouse || '—'],
                ['Size (AUM)', formatCrore(fund.aum)],
                ['Expense ratio', fund.expenseRatio === null ? '—' : `${formatNumber(fund.expenseRatio)}% a year`],
                ['Benchmark', fund.benchmark || '—'],
                ['Minimum SIP', fund.minSip ? `₹${formatNumber(fund.minSip, 0)}` : '—'],
                ['Minimum one-time', fund.minInvestment ? `₹${formatNumber(fund.minInvestment, 0)}` : '—'],
                ['Exit load', fund.exitLoad || '—'],
                ...(fund.lockInYears ? [['Lock-in', `${fund.lockInYears} years`]] : []),
                ['Started', fund.launchDate ? formatDate(fund.launchDate) : '—']
            ]} /></div>
        </Section>
        {fund.managers?.length > 0 && <Managers managers={fund.managers} />}
        {fund.taxImpact && <Section title="Tax when you sell"><p className="px-4 pb-5 text-sm leading-relaxed text-muted lg:px-6">{fund.taxImpact}{fund.stampDuty && ` Stamp duty when you buy: ${fund.stampDuty}.`}</p></Section>}
        <AiAnalysis key={fund.code} fund={fund} />
    </Masonry>
);

const Rolling = ({ history, name }) => {
    const [years, setYears] = useState(3);
    const options = useMemo(() => [1, 3, 5].filter(y => rollingReturns(history, y).length > 20), [history]);
    const chosen = options.includes(years) ? years : options.at(-1);
    const returns = useMemo(() => (chosen ? rollingReturns(history, chosen) : []), [history, chosen]);
    const summary = summarizeRolling(returns);
    const series = useMemo(() => [{ name: 'Yearly return', color: 'var(--series-1)', points: returns }], [returns]);
    if (!chosen) return null;

    return (
        <Section title="Rolling returns" subtitle={`What every investor earned a year by holding for ${chosen} ${chosen === 1 ? 'year' : 'years'}, by the day they sold`}
            action={<Tabs small label="Holding period" value={chosen} onChange={setYears} options={options.map(value => ({ value, label: `${value}Y` }))} />}>
            <div className="px-3 pb-5 lg:px-6">
                <div className="mb-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
                    <Stat label="Middle result"><Return value={summary.median} digits={1} /></Stat>
                    <Stat label="Best"><Return value={summary.best} digits={1} /></Stat>
                    <Stat label="Worst"><Return value={summary.worst} digits={1} /></Stat>
                    <Stat label="Made money">{formatNumber(summary.positive, 0)}% of the time</Stat>
                </div>
                <LineChart key={chosen} series={series} height={240} baseline={0} measure={false} format={(value) => formatPercent(value, 1)} formatAxis={(value) => `${formatNumber(value, 0)}%`} label={`${chosen} year rolling returns of ${name}`} />
            </div>
        </Section>
    );
};

const Performance = ({ fund, history }) => {
    const drop = useMemo(() => maxDrawdown(history), [history]);
    const calendar = useMemo(() => calendarReturns(history), [history]);
    const recent = useMemo(() => volatility(history.slice(-252 * 3)), [history]);
    const ratios = fund.ratios || {};

    return (
        <div className="space-y-5 lg:space-y-6">
            <Section title="Risk" subtitle="Ratios cover three years and are from Groww. The fall and swings are from daily prices.">
                <div className="grid grid-cols-2 gap-x-6 gap-y-5 px-4 pb-5 sm:grid-cols-3 lg:grid-cols-6 lg:px-6">
                    <Stat label="Deepest fall" hint={drop && `${formatDate(drop.from * 1000)} to ${formatDate(drop.to * 1000)}. ${drop.recovered ? `Back by ${formatDate(drop.recovered * 1000)}` : 'Not back yet'}`}>{drop ? <Return value={drop.percent} digits={1} /> : '—'}</Stat>
                    <Stat label="Yearly swings" hint="Lower is steadier">{recent === null ? '—' : `±${formatNumber(recent, 1)}%`}</Stat>
                    <Stat label="Alpha" hint="Extra return over the benchmark">{formatNumber(ratios.alpha)}</Stat>
                    <Stat label="Beta" hint="Above 1 moves more than the market">{formatNumber(ratios.beta)}</Stat>
                    <Stat label="Sharpe" hint="Return for the risk taken. Higher is better">{formatNumber(ratios.sharpe)}</Stat>
                    <Stat label="Sortino" hint="The same, counting only falls">{formatNumber(ratios.sortino)}</Stat>
                </div>
            </Section>
            <Rolling history={history} name={fund.name} />
            <Section title="Month by month" subtitle="Return in each calendar month">
                <div className="overflow-x-auto px-3 pb-5 lg:px-6">
                    <table className="w-full min-w-[720px] border-separate border-spacing-0.5 text-center text-xs tabular-nums">
                        <thead><tr className="text-muted"><th className="py-1 text-left font-medium">Year</th>{MONTHS.map(m => <th key={m} className="font-medium">{m}</th>)}<th className="font-medium">Year</th></tr></thead>
                        <tbody>
                            {calendar.map(row => (
                                <tr key={row.year}>
                                    <th className="py-1.5 pr-2 text-left font-medium text-text">{row.year}</th>
                                    {row.months.map((value, i) => <td key={MONTHS[i]} className="rounded text-text" style={{ background: cellColor(value) }}>{value === null ? '' : formatPercent(value, 1).replace('%', '')}</td>)}
                                    <td className="rounded font-semibold text-text">{formatPercent(row.total, 1)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </Section>
        </div>
    );
};

const HoldingName = ({ holding, className }) => (holding.symbol
    ? <Link to={`/stock/${encodeURIComponent(holding.symbol)}`} className={`${className} hover:text-primary`}>{holding.name}</Link>
    : <span className={className}>{holding.name}</span>);

const Holdings = ({ fund }) => {
    const [showAll, setShowAll] = useState(false);
    const sectors = useMemo(() => {
        const totals = new Map();
        for (const { sector, type, allocation } of fund.holdings) {
            const name = type === 'Equity' ? sector || 'Other shares' : type || 'Other';
            totals.set(name, (totals.get(name) || 0) + (allocation || 0));
        }
        return [...totals].map(([name, percent]) => ({ name, percent })).filter(s => s.percent > 0).sort((a, b) => b.percent - a.percent).slice(0, 10);
    }, [fund]);

    if (!fund.holdings.length) {
        return <Section title="Holdings"><p className="px-6 pb-10 text-center text-sm text-muted">Holdings aren't available for this fund{fund.holdingsUnavailable ? ' right now' : ''}.</p></Section>;
    }
    const holdings = showAll ? fund.holdings : fund.holdings.slice(0, HOLDINGS_SHOWN);
    return (
        <div className="grid items-start gap-5 lg:grid-cols-[1.7fr_1fr] lg:gap-6">
            <Section title="Holdings" subtitle={`${fund.holdings.length} holdings${fund.portfolioDate ? ` • As reported on ${formatDate(fund.portfolioDate)}` : ''}`}>
                <table className="w-full text-left text-sm">
                    <thead><tr className="border-b border-border text-xs text-muted">
                        <th className="px-4 py-2 font-medium lg:px-6">Name</th><th className="px-2 py-2 text-right font-medium">Share</th>
                        <th className="px-2 py-2 text-right font-medium">Today</th><th className="px-4 py-2 text-right font-medium lg:px-6">1Y</th>
                    </tr></thead>
                    <tbody className="divide-y divide-border">
                        {holdings.map((holding, i) => (
                            <tr key={i} className="hover:bg-fill">
                                <td className="px-4 py-2.5 lg:px-6"><HoldingName holding={holding} className="font-medium text-text" /><span className="block text-xs text-muted">{holding.type === 'Equity' ? holding.sector : holding.type}</span></td>
                                <td className="px-2 py-2.5 text-right tabular-nums text-text">{formatNumber(holding.allocation)}%</td>
                                <td className="px-2 py-2.5 text-right"><Return value={holding.changePercent} /></td>
                                <td className="px-4 py-2.5 text-right lg:px-6"><Return value={holding.return1y} digits={1} /></td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                {fund.holdings.length > HOLDINGS_SHOWN && (
                    <button onClick={() => setShowAll(!showAll)} className="w-full border-t border-border py-3 text-sm font-medium text-primary hover:bg-fill">
                        {showAll ? 'Show fewer' : `Show all ${fund.holdings.length} holdings`}
                    </button>
                )}
            </Section>
            <Section title="Where the money is"><div className="px-4 pb-5 lg:px-6"><BarList items={sectors} /></div></Section>
        </div>
    );
};

/** For search engines */
const describe = ({ name, subCategory, return1y, return3y, return5y, expenseRatio }) => {
    const returns = [['1 year', return1y], ['3 years', return3y], ['5 years', return5y]].filter(([, value]) => value !== null && value !== undefined);
    return `${name} (direct growth, ${subCategory}): ${returns.map(([period, value]) => `${formatNumber(value, 1)}% ${period === '1 year' ? 'in 1 year' : `a year over ${period}`}`).join(', ')}${returns.length ? '. ' : ''}`
        + `${expenseRatio ? `Costs ${formatNumber(expenseRatio)}% a year. ` : ''}See its NAV, holdings, risk and rolling returns.`;
};

const FundDetails = () => {
    const { code } = useParams();
    const { data, error, loading, reload } = useApi(`/funds/${encodeURIComponent(code)}`);
    const navs = useApi(`/funds/${encodeURIComponent(code)}/history`);
    const [tab, setTab] = useState('overview');
    useTitle(data?.fund.name, data && describe(data.fund));

    if (!data) {
        return (
            <div className="space-y-4">
                <BackButton fallback="/market" />
                {error && !loading ? <LoadError error={error} onRetry={error.status === 404 ? null : reload} /> : <Spinner />}
            </div>
        );
    }

    const { fund } = data;
    const history = navs.data?.history;
    const chartState = navs.error && !navs.loading ? <LoadError error={navs.error} onRetry={navs.reload} /> : <Skeleton className="h-[380px]" />;

    return (
        <div className="space-y-5 lg:space-y-6">
            <BackButton fallback="/market" />
            <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
                <div className="flex gap-4">
                    <Avatar name={fund.name} className="h-14 w-14 text-lg" />
                    <div>
                        <h1 className="font-display text-2xl font-semibold leading-tight tracking-tight lg:text-4xl">{fund.name}</h1>
                        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                            <Badge>{fund.category} • {fund.subCategory}</Badge>
                            {fund.rating && <Stars rating={fund.rating} />}
                            {fund.risk && <RiskMeter risk={fund.risk} />}
                        </div>
                    </div>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Link to={`/portfolio?add=mf:${fund.code}`} className="button-main"><Plus className="h-4 w-4" /> Add to portfolio</Link>
                    <AddToWatchlistButton type="mf" itemId={fund.code} name={fund.name} />
                    <Link to={`/compare?funds=${fund.code}`} className="button-quiet"><GitCompareArrows className="h-4 w-4" /> Compare</Link>
                </div>
            </div>

            <div className="grid items-start gap-5 lg:grid-cols-[1fr_260px] lg:gap-6">
                <section className="card min-w-0 p-4 lg:p-6" aria-label="Price">
                    <div className="mb-3 flex items-baseline gap-3">
                        <p className="text-3xl font-semibold tracking-tight">{formatPrice(fund.nav)}</p>
                        <p className="text-sm text-muted"><Return value={fund.return1d} /> last day</p>
                        {fund.navDate && <p className="ml-auto text-xs text-muted">NAV on {formatDate(fund.navDate)}</p>}
                    </div>
                    {history ? <PriceChart history={history} periods={PERIODS} name={fund.name} /> : chartState}
                </section>
                <div className="card grid grid-cols-2 gap-5 p-5 lg:grid-cols-1">
                    {[['6 months', 'return6m'], ...LONG_RETURNS].map(([label, key]) => <Stat key={key} label={label}><Return value={fund[key]} className="text-xl" /></Stat>)}
                    <Stat label="Yearly cost">{fund.expenseRatio === null ? '—' : `${formatNumber(fund.expenseRatio)}%`}</Stat>
                    <Stat label="Fund size">{formatCrore(fund.aum)}</Stat>
                </div>
            </div>

            <FundRating key={fund.code} code={fund.code} />
            <PageTabs label="About this fund" options={TABS} value={tab} onChange={setTab} />
            <div key={tab} className="page-enter">
                {tab === 'overview' && <Overview fund={fund} />}
                {tab === 'performance' && (history?.length > 60 ? <Performance fund={fund} history={history} /> : history ? <p className="py-10 text-center text-sm text-muted">This fund is too new for these figures.</p> : chartState)}
                {tab === 'holdings' && <Holdings key={fund.code} fund={fund} />}
                {tab === 'timemachine' && (
                    <Section title="If you had invested earlier" subtitle="From this fund's real daily prices, before tax" className="max-w-3xl">
                        <div className="px-4 pb-6 pt-2 lg:px-6"><TimeMachine code={fund.code} name={fund.name} /></div>
                    </Section>
                )}
            </div>
        </div>
    );
};

export default FundDetails;
