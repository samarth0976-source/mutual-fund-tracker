import { useMemo, useState } from 'react';
import { ArrowRight, ChartNoAxesCombined, Coins, Compass, FileUp, Gem, Layers, PieChart, Rocket, Star, TrendingUp, Trophy } from 'lucide-react';
import { Link } from 'react-router-dom';
import Heatmap from '../components/charts/Heatmap';
import LineChart from '../components/charts/LineChart';
import Sparkline from '../components/charts/Sparkline';
import { Story } from '../components/Layout/News';
import SignInLink from '../components/SignInLink';
import { Avatar, Badge, LoadError, Return, Section, Skeleton, Tabs } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { useApi } from '../hooks/useApi';
import { useTitle } from '../hooks/useTitle';
import { formatCrore, formatDate, formatGain, formatMoney, formatNumber, formatPrice, formatShortMoney } from '../utils/format';

const LARGE_COMPANY = 5000; // Crore rupees
const PERIODS = [['return6m', '6M'], ['return1y', '1Y'], ['return3y', '3Y'], ['return5y', '5Y']].map(([value, label]) => ({ value, label }));

const COLLECTIONS = [
    { label: 'High return', query: 'high=1', icon: TrendingUp },
    { label: 'Gold & silver', query: 'cat=Commodities', icon: Gem },
    { label: '5 star', query: 'rating=5', icon: Star },
    { label: 'Large cap', query: 'cat=Equity%2FLarge%20Cap', icon: Trophy },
    { label: 'Mid cap', query: 'cat=Equity%2FMid%20Cap', icon: Layers },
    { label: 'Small cap', query: 'cat=Equity%2FSmall%20Cap', icon: Coins }
];

const greeting = () => {
    const hour = new Date().getHours();
    return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
};

const PortfolioCard = () => {
    const { data, error, loading, reload } = useApi('/portfolio');
    const series = useMemo(() => (data?.history.length > 1 ? [{ name: 'Value', color: 'var(--series-1)', points: data.history }] : []), [data]);

    if (!data) {
        return <section className="card h-full min-h-[280px] p-5 lg:p-6">{error && !loading ? <LoadError error={error} onRetry={reload} /> : <Skeleton className="h-full min-h-[230px]" />}</section>;
    }
    if (!data.holdings.length) {
        return (
            <section className="flex h-full min-h-[280px] flex-col justify-between rounded-2xl bg-ink p-6 text-on-ink lg:p-7">
                <PieChart className="h-7 w-7 opacity-80" />
                <div>
                    <h2 className="font-display text-2xl font-semibold leading-tight lg:text-3xl">See what your money really earned</h2>
                    <p className="mt-2 max-w-md text-sm opacity-75">Import one statement, or add your funds and shares yourself. FundX follows their value, your yearly return, and how you did against the NIFTY 50.</p>
                    <div className="mt-5 flex flex-wrap gap-2">
                        <Link to="/portfolio?import=1" className="button bg-on-ink text-ink hover:opacity-90"><FileUp className="h-4 w-4" /> Import statement</Link>
                        <Link to="/portfolio" className="button border border-on-ink/40 text-on-ink hover:bg-on-ink/10">Add by hand</Link>
                    </div>
                </div>
            </section>
        );
    }

    const { summary } = data;
    return (
        <section className="card flex h-full flex-col justify-between overflow-hidden">
            <div className="flex flex-wrap items-start justify-between gap-4 p-5 pb-0 lg:p-6 lg:pb-0">
                <div>
                    <h2 className="text-sm text-muted">Your portfolio</h2>
                    <p className="mt-1 text-4xl font-semibold tracking-tight text-text">{formatMoney(summary.current)}</p>
                    <p className="mt-1.5 text-sm text-muted"><Return value={summary.dayChangePercent} /> <span className="tabular-nums">({formatGain(summary.dayChange)})</span> last day</p>
                </div>
                <Link to="/portfolio" className="button-quiet">Open <ArrowRight className="h-4 w-4" /></Link>
            </div>
            <LineChart series={series} height={130} axis={false} area measure={false} format={formatMoney} label="Portfolio value over time" />
            <div className="grid grid-cols-3 divide-x divide-border border-t border-border text-center">
                {[['Invested', formatShortMoney(summary.invested)], ['Total gain', <Return key="gain" value={summary.gainPercent} />], ['Yearly (XIRR)', <Return key="xirr" value={summary.xirr} />]].map(([label, value]) => (
                    <div key={label} className="px-2 py-3"><p className="text-xs text-muted">{label}</p><p className="mt-0.5 text-sm font-semibold">{value}</p></div>
                ))}
            </div>
        </section>
    );
};

const Entrance = ({ to, icon: Icon, title, children }) => (
    <Link to={to} className="card group flex items-center justify-between gap-4 p-5 transition hover:border-primary/60 lg:px-6">
        <span className="flex items-center gap-4"><span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary"><Icon className="h-5 w-5" /></span><span><span className="block font-display text-lg font-semibold">{title}</span><span className="text-sm text-muted">{children}</span></span></span>
        <ArrowRight className="h-5 w-5 flex-shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
    </Link>
);

/** Takes the portfolio's place for people without an account */
const Welcome = () => (
    <section className="flex h-full min-h-[280px] flex-col justify-between gap-8 rounded-2xl bg-ink p-6 text-on-ink lg:p-8">
        <div>
            <h1 className="font-display text-3xl font-semibold leading-[1.1] tracking-tight lg:text-[2.6rem]">Know what you're buying before you buy it</h1>
            <p className="mt-3 max-w-lg text-sm leading-relaxed opacity-75">Say what you need and see which funds, shares and IPOs fit, how far they fell, and how often it really worked. Free, and you can look around without an account.</p>
            <Link to="/finder" className="button mt-5 bg-on-ink text-ink hover:opacity-90"><Compass className="h-4 w-4" /> Show me what to buy</Link>
        </div>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-on-ink/20 pt-4 text-sm"><PieChart className="h-4 w-4 opacity-75" /> <span className="opacity-75">Already investing?</span> <SignInLink to="/signup" className="font-medium underline underline-offset-4">Create a free account to follow your own money</SignInLink></p>
    </section>
);

const MarketPulse = () => {
    const { data, error, loading, reload } = useApi('/market/indices', { refreshMs: 60 * 1000 });
    const charts = useApi('/market/intraday', { refreshMs: 5 * 60 * 1000 }).data?.charts;
    const [selected, setSelected] = useState('NIFTY 50');
    const indices = data?.indices.slice(0, 6) || [];
    const index = indices.find(i => i.name === selected) || indices[0];
    const chart = charts?.[index?.name];
    const positive = index?.changePercent >= 0;
    const series = useMemo(() => (chart ? [{ name: selected, color: positive ? 'var(--success)' : 'var(--danger)', points: chart.points }] : []), [chart, selected, positive]);

    if (!data) return <section className="card h-full min-h-[280px] p-5">{error && !loading ? <LoadError error={error} onRetry={reload} /> : <Skeleton className="h-full min-h-[240px]" />}</section>;
    return (
        <section className="card grid h-full overflow-hidden sm:grid-cols-[1fr_210px]" aria-label="Markets today">
            <div className="min-w-0 p-5 lg:p-6">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                    <h2 className="text-sm text-muted">{index.name}</h2>
                    {chart && <p className="text-xs text-muted">{formatDate(chart.points.at(-1)[0] * 1000)}</p>}
                </div>
                <p className="mt-1 text-3xl font-semibold tracking-tight text-text">{formatNumber(index.price)}</p>
                <p className="mt-1 text-sm"><Return value={index.changePercent} /> <span className="tabular-nums text-muted">({index.change > 0 ? '+' : '−'}{formatNumber(Math.abs(index.change))})</span></p>
                <div className="mt-3">
                    {chart ? <LineChart key={index.name} series={series} height={222} area baseline={chart.previousClose} format={(value) => formatNumber(value)} formatAxis={(value) => formatNumber(value, 0)} label={`${index.name} today`} />
                        : <div className="h-[222px]" />}
                </div>
            </div>
            <ul className="grid grid-cols-2 border-t border-border sm:grid-cols-1 sm:border-l sm:border-t-0">
                {indices.map(item => (
                    <li key={item.name}>
                        <button onClick={() => setSelected(item.name)} aria-pressed={item === index}
                            className={`flex h-full w-full items-center justify-between gap-2 px-4 py-2.5 text-left transition-colors ${item === index ? 'bg-fill' : 'hover:bg-fill'}`}>
                            <span className="min-w-0"><span className="block truncate text-xs text-muted">{item.name}</span><Return value={item.changePercent} className="text-sm" /></span>
                            <Sparkline points={charts?.[item.name]?.points} positive={item.changePercent >= 0} width={52} height={24} />
                        </button>
                    </li>
                ))}
            </ul>
        </section>
    );
};

const MOVERS = {
    gainers: { label: 'Gainers', order: (a, b) => b.changePercent - a.changePercent },
    losers: { label: 'Losers', order: (a, b) => a.changePercent - b.changePercent },
    active: { label: 'Most traded', order: (a, b) => b.volume * b.price - a.volume * a.price }
};

const Movers = ({ stocks }) => {
    const [kind, setKind] = useState('gainers');
    const shown = useMemo(() => stocks.filter(s => s.marketCap >= LARGE_COMPANY && s.changePercent !== null).sort(MOVERS[kind].order).slice(0, 7), [stocks, kind]);
    return (
        <Section title="Moving today" className="h-full" action={<Tabs small label="Kind" value={kind} onChange={setKind} options={Object.entries(MOVERS).map(([value, { label }]) => ({ value, label }))} />}>
            <ul className="px-2 pb-2">
                {shown.map(stock => (
                    <li key={stock.symbol}>
                        <Link to={`/stock/${encodeURIComponent(stock.symbol)}`} className="flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-fill lg:px-4">
                            <Avatar name={stock.name} className="h-9 w-9 text-xs" />
                            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-text">{stock.name}</span><span className="text-xs text-muted">{stock.symbol}</span></span>
                            <span className="text-right text-sm tabular-nums"><span className="block font-medium text-text">{formatPrice(stock.price)}</span><Return value={stock.changePercent} className="text-xs" /></span>
                        </Link>
                    </li>
                ))}
            </ul>
            <p className="px-4 pb-4 text-xs text-muted lg:px-6">Companies worth over ₹{formatNumber(LARGE_COMPANY, 0)} Cr</p>
        </Section>
    );
};

const TopFunds = () => {
    const [period, setPeriod] = useState('return1y');
    const { data, error, loading, reload } = useApi(`/funds/highlights?period=${period}`);
    return (
        <Section title="Top performing funds" subtitle={data ? `Highest return out of ${formatNumber(data.totalFunds, 0)} funds` : 'Loading...'}
            action={<Tabs small label="Period" options={PERIODS} value={period} onChange={setPeriod} />}>
            {!data && error && !loading && <LoadError error={error} onRetry={reload} />}
            {!data && (loading || !error) && <div className="space-y-2 p-4">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-12" />)}</div>}
            {data && (
                <ol className="px-2 pb-3">
                    {data.top.slice(0, 7).map((fund, i) => (
                        <li key={fund.code}>
                            <Link to={`/fund/${fund.code}`} className="flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-fill lg:px-4">
                                <span className="w-5 text-sm tabular-nums text-muted">{i + 1}</span>
                                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-text">{fund.name}</span><span className="text-xs text-muted">{fund.subCategory} • {formatCrore(fund.aum)}</span></span>
                                <Return value={fund[period]} className="text-sm" />
                            </Link>
                        </li>
                    ))}
                </ol>
            )}
        </Section>
    );
};

const IpoList = () => {
    const { data } = useApi('/ipo');
    const next = data ? [...data.ongoing.map(ipo => ({ ...ipo, open: true })), ...data.upcoming.filter(ipo => ipo.openDate)].slice(0, 5) : null;
    return (
        <Section title="IPOs to watch" action={<Link to="/ipo" className="link text-sm">All IPOs</Link>}>
            {!next && <div className="space-y-2 p-4"><Skeleton className="h-12" /><Skeleton className="h-12" /></div>}
            {next && !next.length && <p className="px-6 pb-6 text-sm text-muted">No IPO dates are announced right now.</p>}
            <ul className="px-2 pb-3">
                {next?.map(ipo => (
                    <li key={ipo.id}>
                        <Link to={`/ipo/${ipo.id}`} className="flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-fill lg:px-4">
                            <Avatar name={ipo.name} className="h-9 w-9 text-xs" />
                            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-text">{ipo.name}</span><span className="text-xs text-muted">{ipo.open ? `Closes ${formatDate(ipo.closeDate)}` : `Opens ${formatDate(ipo.openDate)}`}</span></span>
                            {ipo.open ? <Badge tone="success">Open</Badge> : <span className="text-sm tabular-nums text-muted">{ipo.maxPrice ? `₹${formatNumber(ipo.maxPrice, 0)}` : ''}</span>}
                        </Link>
                    </li>
                ))}
            </ul>
        </Section>
    );
};

const Dashboard = () => {
    const { user, loading, connectionError } = useAuth();
    const isVisitor = !user && !loading && !connectionError;
    useTitle();
    const stocks = useApi('/market/stocks', { refreshMs: 5 * 60 * 1000 });
    const news = useApi('/news').data?.news;
    const largest = useMemo(() => (stocks.data?.stocks || []).slice(0, 60), [stocks.data]);

    return (
        <div className="space-y-5 lg:space-y-6">
            {!isVisitor && <h1 className="font-display text-3xl font-semibold tracking-tight lg:text-4xl">{greeting()}{user && `, ${user.username}`}</h1>}

            <div className="grid gap-5 lg:grid-cols-2 lg:gap-6">
                {isVisitor ? <Welcome /> : <PortfolioCard />}
                <MarketPulse />
            </div>

            <div className={isVisitor ? '' : 'grid gap-5 lg:grid-cols-2 lg:gap-6'}>
                {!isVisitor && <Entrance to="/finder" icon={Compass} title="What to buy">A plan with exact amounts for your needs, the best ranked funds, and shares rated Buy, Hold or Avoid</Entrance>}
                <Entrance to="/trade" icon={ChartNoAxesCombined} title="Trade lab">Live through the March 2020 crash or an election day with play money, and try to beat a model at calling the next candle</Entrance>
            </div>

            <nav aria-label="Fund collections" className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 lg:mx-0 lg:grid lg:grid-cols-6 lg:px-0">
                {COLLECTIONS.map(({ label, query, icon: Icon }) => (
                    <Link key={label} to={`/market?${query}`} className="card group flex min-w-[8.5rem] items-center gap-3 px-4 py-3.5 transition hover:border-primary/60">
                        <Icon className="h-5 w-5 flex-shrink-0 text-primary transition-transform group-hover:-rotate-6 group-hover:scale-110" />
                        <span className="whitespace-nowrap text-sm font-medium text-text">{label}</span>
                    </Link>
                ))}
            </nav>

            {!stocks.data && stocks.error && !stocks.loading ? <section className="card"><LoadError error={stocks.error} onRetry={stocks.reload} /></section> : (
                <div className="grid gap-5 lg:grid-cols-[1.7fr_1fr] lg:gap-6">
                    <Section title="Market map" subtitle="The 60 largest companies, by value and today's change" className="hidden sm:block"
                        action={<Link to="/stocks" className="link text-sm">All stocks</Link>}>
                        <div className="px-4 pb-5 lg:px-6">{stocks.data ? <Heatmap stocks={largest} height={420} /> : <Skeleton className="h-[420px]" />}</div>
                    </Section>
                    {stocks.data ? <Movers stocks={stocks.data.stocks} /> : <Skeleton className="h-[480px]" />}
                </div>
            )}

            <div className="grid gap-5 lg:grid-cols-3 lg:gap-6">
                <TopFunds />
                <IpoList />
                <Section title="In the news" subtitle="From Groww">
                    <div className="max-h-[470px] overflow-y-auto pb-2 lg:px-2">
                        {news ? news.slice(0, 8).map(story => <Story key={story.id} story={story} />) : <p className="px-4 pb-6 text-sm text-muted">News isn't available right now.</p>}
                    </div>
                </Section>
            </div>
            <Link to="/tools" className="card flex items-center justify-between gap-4 p-5 transition hover:border-primary/60 lg:p-6">
                <span className="flex items-center gap-4"><Rocket className="h-6 w-6 text-primary" /><span><span className="block font-display text-lg font-semibold">Plan a goal</span><span className="text-sm text-muted">SIP, lump sum, goal and withdrawal calculators, and a time machine with real prices</span></span></span>
                <ArrowRight className="h-5 w-5 flex-shrink-0 text-muted" />
            </Link>
        </div>
    );
};

export default Dashboard;
