import { useMemo, useState } from 'react';
import { Download, FileUp, Lock, PieChart, Plus, Trash2 } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import Advice from '../components/Advice';
import AddEntryDialog from '../components/AddEntryDialog';
import ImportDialog from '../components/ImportDialog';
import { BarList } from '../components/charts/Bars';
import LineChart from '../components/charts/LineChart';
import { Alert, Avatar, Badge, EmptyState, LoadError, PageTabs, PageTitle, Return, Section, Skeleton, Stat, Tabs } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { useApi } from '../hooks/useApi';
import { useTitle } from '../hooks/useTitle';
import { api } from '../services/api';
import { formatDate, formatGain, formatMoney, formatNumber, formatPrice, formatShortMoney, formatUnits } from '../utils/format';
import { todayInIndia } from '../utils/ipo';
import { toast } from '../utils/toast';

const TABS = [['holdings', 'Holdings'], ['advice', 'Advice'], ['spread', 'Spread'], ['xray', 'X-ray'], ['entries', 'Transactions']].map(([value, label]) => ({ value, label }));
const GROUPS = [['category', 'Type'], ['subCategory', 'Category'], ['fundHouse', 'Fund house']].map(([value, label]) => ({ value, label }));
const KIND_LABELS = { buy: 'Bought', sell: 'Sold', sip: 'SIP', payout: 'Dividend' };
const ENTRIES_SHOWN = 100;

const amountOf = ({ amount, units, price }) => amount ?? units * price;

const linkTo = ({ type, itemId }) => `/${type === 'mf' ? 'fund' : 'stock'}/${encodeURIComponent(itemId)}`;

const downloadCsv = (entries) => {
    // A leading apostrophe stops spreadsheets from running text as a formula
    const cell = (value) => `"${String(value ?? '').replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;
    const rows = [['Date', 'End date', 'Investment', 'Kind', 'Units', 'Price', 'Amount'],
        ...entries.map(e => [e.date, e.endDate, e.name, KIND_LABELS[e.kind], e.units, e.price, amountOf(e)])];
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([`\uFEFF${rows.map(row => row.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv' }));
    link.download = `fundx-portfolio-${todayInIndia()}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
};

const Summary = ({ data }) => {
    const { summary, history } = data;
    const series = useMemo(() => [
        { name: 'Your portfolio', color: 'var(--series-1)', points: history.map(([time, value]) => [time, value]) },
        ...(history.every(point => point[3] !== null) ? [{ name: 'Same money in NIFTY 50', color: 'var(--series-2)', points: history.map(point => [point[0], point[3]]) }] : []),
        { name: 'Invested', color: 'var(--muted)', points: history.map(point => [point[0], point[2]]), dashed: true }
    ], [history]);
    const ahead = summary.xirr !== null && summary.benchmarkXirr !== null ? summary.xirr - summary.benchmarkXirr : null;

    return (
        <section className="card grid overflow-hidden lg:grid-cols-[320px_1fr]" aria-label="Summary">
            <div className="flex flex-col justify-between gap-6 border-b border-border p-5 lg:border-b-0 lg:border-r lg:p-7">
                <div>
                    <p className="text-sm text-muted">Worth now</p>
                    <p className="mt-1 text-4xl font-semibold tracking-tight" data-testid="portfolio-value">{formatMoney(summary.current)}</p>
                    <p className="mt-1.5 text-sm text-muted"><Return value={summary.dayChangePercent} /> ({formatGain(summary.dayChange)}) last day</p>
                </div>
                <div className="grid grid-cols-2 gap-5">
                    <Stat label="Invested">{formatShortMoney(summary.invested)}</Stat>
                    <Stat label="Gain"><Return value={summary.gainPercent} /></Stat>
                    <Stat label="Yearly return (XIRR)">{summary.xirr === null ? <span className="text-sm font-normal text-muted">After a month</span> : <Return value={summary.xirr} />}</Stat>
                    <Stat label="NIFTY 50, same dates"><Return value={summary.benchmarkXirr} /></Stat>
                </div>
                {Math.abs(summary.realised) >= 1 && <p className="text-sm text-muted">Profit from sales: <span className="font-medium text-text">{formatGain(summary.realised)}</span></p>}
                {ahead !== null && <p className="rounded-xl bg-fill px-4 py-3 text-sm text-text">You are <strong>{formatNumber(Math.abs(ahead))}% a year {ahead >= 0 ? 'ahead of' : 'behind'}</strong> the NIFTY 50, not counting its dividends.</p>}
            </div>
            <div className="min-w-0 p-3 lg:p-6">
                <p className="mb-3 flex flex-wrap gap-x-5 gap-y-1 px-2 text-xs text-muted">{series.map(line => <span key={line.name} className="flex items-center gap-2"><span className="h-0.5 w-4 rounded" style={{ background: line.color }} />{line.name}</span>)}</p>
                <LineChart series={series} height={320} measure={false} format={formatMoney} formatAxis={formatShortMoney} label="Portfolio value over time" />
            </div>
        </section>
    );
};

const Holdings = ({ holdings, total }) => (
    <Section title={`${holdings.length} ${holdings.length === 1 ? 'investment' : 'investments'}`}>
        <ul className="divide-y divide-border">
            {holdings.map(h => (
                <li key={`${h.type}:${h.itemId}`}>
                    <Link to={linkTo(h)} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3.5 transition-colors hover:bg-fill lg:grid-cols-[auto_1fr_120px_130px_120px_130px] lg:px-6">
                        <Avatar name={h.name} />
                        <span className="min-w-0"><span className="block truncate text-sm font-medium text-text">{h.name}</span>
                            <span className="block truncate text-xs text-muted">{formatUnits(h.units)} × {formatPrice(h.price)} • {formatNumber((h.current / total) * 100, 1)}% of total{h.costIsEstimated && ' • Cost estimated'}</span></span>
                        <span className="hidden text-right text-sm lg:block"><span className="block text-xs text-muted">Last day</span><Return value={h.dayChangePercent} /></span>
                        <span className="hidden text-right text-sm lg:block"><span className="block text-xs text-muted">Invested</span><span className="tabular-nums">{formatMoney(h.invested)}</span></span>
                        <span className="hidden text-right text-sm lg:block"><span className="block text-xs text-muted">XIRR</span><Return value={h.xirr} /></span>
                        <span className="text-right text-sm"><span className="block font-semibold tabular-nums text-text">{formatMoney(h.current)}</span><Return value={h.gainPercent} className="text-xs" /></span>
                    </Link>
                </li>
            ))}
        </ul>
    </Section>
);

const Spread = ({ holdings, total }) => {
    const [group, setGroup] = useState('category');
    const items = Object.entries(Object.groupBy(holdings, h => h[group] || 'Not a fund'))
        .map(([name, members]) => ({ name, percent: (members.reduce((sum, h) => sum + h.current, 0) / total) * 100 })).sort((a, b) => b.percent - a.percent);
    return (
        <Section title="Where your money is" className="max-w-3xl" action={<Tabs small label="Group by" options={GROUPS} value={group} onChange={setGroup} />}>
            <div className="px-4 pb-6 pt-2 lg:px-6"><BarList items={items} /></div>
        </Section>
    );
};

const Xray = () => {
    const { user } = useAuth();
    const { data, error, loading, reload } = useApi(user.isPro ? '/portfolio/xray' : null);

    if (!user.isPro) {
        return (
            <section className="card"><EmptyState icon={Lock} title="See through your funds" action={<Link to="/payment" className="button-main">Unlock with Pro</Link>}>
                X-ray adds up the companies inside all your funds, shows how much your funds overlap, and what they cost you a year in rupees.
            </EmptyState></section>
        );
    }
    if (!data) return error && !loading ? <section className="card"><LoadError error={error} onRetry={reload} /></section> : <Skeleton className="h-96" />;
    const pairs = data.overlap ? [...data.overlap.pairs].sort((a, b) => b.percent - a.percent) : [];
    const nameOf = (code) => data.overlap.funds.find(fund => fund.code === code).name;
    return (
        <div className="grid items-start gap-5 lg:grid-cols-2 lg:gap-6">
            <Section title="Companies you really own" subtitle={`${formatNumber(data.companyCount, 0)} companies, directly and through funds`}>
                <div className="px-4 pb-6 lg:px-6"><BarList items={data.companies.map(c => ({ ...c, key: c.symbol || c.name }))}
                    renderName={(c) => (c.symbol ? <Link to={`/stock/${encodeURIComponent(c.symbol)}`} className="hover:text-primary">{c.name}</Link> : c.name)} /></div>
            </Section>
            <div className="space-y-5 lg:space-y-6">
                <Section title="What your funds cost">
                    <div className="px-4 pb-5 lg:px-6"><p className="text-3xl font-semibold tracking-tight">{formatMoney(data.yearlyCost)} a year</p><p className="mt-1 text-sm text-muted">{data.costPercent === null ? 'No fund costs are known.' : `${formatNumber(data.costPercent)}% on average. It is already taken out of the prices you see.`}</p></div>
                </Section>
                <Section title="Funds that overlap" subtitle="Share invested in the same companies, for your six largest funds">
                    {pairs.length ? <ul className="divide-y divide-border">{pairs.slice(0, 8).map(p => (
                        <li key={`${p.a}-${p.b}`}><Link to={`/compare?funds=${p.a},${p.b}`} className="flex items-center justify-between gap-4 px-4 py-3 text-sm hover:bg-fill lg:px-6"><span className="min-w-0 text-muted"><span className="text-text">{nameOf(p.a)}</span> and <span className="text-text">{nameOf(p.b)}</span></span><span className="font-semibold tabular-nums">{formatNumber(p.percent, 0)}%</span></Link></li>
                    ))}</ul> : <p className="px-4 pb-5 text-sm text-muted lg:px-6">Add a second fund to see this.</p>}
                </Section>
                {data.sectors.length > 0 && <Section title="Sectors, through your funds"><div className="px-4 pb-6 lg:px-6"><BarList items={data.sectors} /></div></Section>}
            </div>
        </div>
    );
};

const Entries = ({ entries, onChanged }) => {
    const [error, setError] = useState(null);
    const [busyId, setBusyId] = useState(null);
    const [confirming, setConfirming] = useState(null);
    const [shown, setShown] = useState(ENTRIES_SHOWN);
    const imported = entries.filter(entry => entry.imported).length;

    const run = async (id, path, method, message) => {
        setBusyId(id);
        setError(null);
        try {
            await api(`/portfolio/${path}`, { method });
            toast(message);
            onChanged();
        } catch (err) {
            setError(err.message);
        }
        setBusyId(null);
        setConfirming(null);
    };

    return (
        <Section title="Transactions" subtitle={`${formatNumber(entries.length, 0)} in all${imported ? `, ${formatNumber(imported, 0)} from statements` : ''}`}
            action={<div className="flex flex-wrap gap-2">
                {imported > 0 && (confirming === 'import'
                    ? <><button onClick={() => setConfirming(null)} className="button-quiet">Keep</button><button disabled={busyId === 'import'} onClick={() => run('import', 'import', 'DELETE', 'Imported transactions removed')} className="button-danger">Remove {formatNumber(imported, 0)}</button></>
                    : <button onClick={() => setConfirming('import')} className="button-quiet">Undo imports</button>)}
                <button onClick={() => downloadCsv(entries)} className="button-quiet"><Download className="h-4 w-4" /> Download</button>
            </div>}>
            {error && <div className="px-4 pb-3 lg:px-6"><Alert>{error}</Alert></div>}
            <ul className="divide-y divide-border">
                {entries.slice(0, shown).map(entry => {
                    const running = entry.kind === 'sip' && (!entry.endDate || entry.endDate > todayInIndia());
                    return (
                        <li key={entry.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 lg:px-6">
                            <span className="w-16"><Badge tone={{ sell: 'danger', sip: 'primary', buy: 'success', payout: 'accent' }[entry.kind]}>{KIND_LABELS[entry.kind]}</Badge></span>
                            <span className="min-w-[9rem] flex-1"><Link to={linkTo(entry)} className="block truncate text-sm font-medium text-text hover:text-primary">{entry.name}</Link>
                                <span className="text-xs text-muted">{entry.opening ? `From before ${formatDate(entry.date)}, cost estimated` : formatDate(entry.date)}{entry.kind === 'sip' && (running ? ' until now' : ` to ${formatDate(entry.endDate)}`)}</span></span>
                            <span className="text-right text-sm tabular-nums">{entry.kind === 'sip' ? `${formatMoney(entry.amount)} a month` : entry.kind === 'payout' ? formatMoney(entry.amount) : <>{entry.price === 0 ? 'No cost' : formatMoney(entry.units * entry.price)}<span className="block text-xs text-muted">{formatUnits(entry.units)} × {formatPrice(entry.price)}</span></>}</span>
                            {confirming === entry.id ? (
                                <span className="flex gap-2"><button onClick={() => setConfirming(null)} className="button-quiet !px-3 !py-1.5">Keep</button><button disabled={busyId === entry.id} onClick={() => run(entry.id, `entries/${entry.id}`, 'DELETE', 'Deleted')} className="button-danger !px-3 !py-1.5">Delete</button></span>
                            ) : (
                                <span className="flex items-center gap-1">
                                    {running && <button disabled={busyId === entry.id} onClick={() => run(entry.id, `entries/${entry.id}/stop`, 'POST', 'SIP stopped')} className="px-2 text-sm text-muted hover:text-text">Stop</button>}
                                    <button onClick={() => setConfirming(entry.id)} aria-label={`Delete ${KIND_LABELS[entry.kind]} ${entry.name}`} className="icon-button hover:!text-danger"><Trash2 className="h-4 w-4" /></button>
                                </span>
                            )}
                        </li>
                    );
                })}
            </ul>
            {entries.length > shown && <button onClick={() => setShown(shown + ENTRIES_SHOWN)} className="w-full border-t border-border py-3 text-sm font-medium text-primary hover:bg-fill">Show more</button>}
        </Section>
    );
};

/** Loads the name for links such as /portfolio?add=mf:120828 */
const AddFromLink = ({ link, onClose, onSaved }) => {
    const [type, itemId] = [link.slice(0, link.indexOf(':')), link.slice(link.indexOf(':') + 1)];
    const { data, error } = useApi(type === 'mf' ? `/funds/${encodeURIComponent(itemId)}` : `/market/security?name=${encodeURIComponent(itemId)}`);
    const found = data?.fund || data?.security;
    if (error) return <AddEntryDialog onClose={onClose} onSaved={onSaved} />;
    if (!found) return null;
    const item = data.fund
        ? { type: 'mf', itemId: found.code, name: found.name, detail: `${found.category} • ${found.subCategory}` }
        : { type: found.type, itemId: found.symbol, name: found.name, detail: found.symbol };
    return <AddEntryDialog initial={item} onClose={onClose} onSaved={onSaved} />;
};

const Portfolio = () => {
    const [params, setParams] = useSearchParams();
    const { data, error, loading, reload } = useApi('/portfolio');
    const [adding, setAdding] = useState(false);
    const [importing, setImporting] = useState(() => params.has('import'));
    const [tab, setTab] = useState(() => (TABS.some(({ value }) => value === params.get('tab')) ? params.get('tab') : 'holdings'));
    useTitle('Portfolio');

    const close = () => {
        setAdding(false);
        if (params.has('add')) setParams({}, { replace: true });
    };
    const closeImport = () => {
        setImporting(false);
        if (params.has('import')) setParams({}, { replace: true });
    };
    const saved = (item) => {
        close();
        toast(`${item.name} saved`);
        reload();
    };
    const importButton = (main) => <button onClick={() => setImporting(true)} className={main ? 'button-main' : 'button-quiet'}><FileUp className="h-4 w-4" /> Import statement</button>;
    const addButton = (main) => <button onClick={() => setAdding(true)} className={main ? 'button-main' : 'button-quiet'}><Plus className="h-4 w-4" /> Add investment</button>;
    const hasEntries = data?.entries.length > 0;
    const total = data?.summary.current || 1;

    return (
        <div className="space-y-5 lg:space-y-6">
            <PageTitle title="Portfolio" action={hasEntries && <div className="flex flex-wrap gap-2">{importButton(false)}{addButton(true)}</div>}>Your funds, shares and ETFs, valued at the latest price</PageTitle>

            {!data && (error && !loading ? <div className="card"><LoadError error={error} onRetry={reload} /></div> : <><Skeleton className="h-96" /><Skeleton className="h-64" /></>)}
            {data && !hasEntries && (
                <div className="card"><EmptyState icon={PieChart} title="Bring in everything at once" action={<div className="flex flex-wrap justify-center gap-2">{importButton(true)}{addButton(false)}</div>}>
                    Import one free statement and every mutual fund you ever bought appears here, whichever app you used. Add shares, ETFs or a single SIP by hand.
                </EmptyState></div>
            )}
            {data?.unavailable.length > 0 && <Alert>Prices couldn't be loaded for {data.unavailable.join(', ')}, so {data.unavailable.length === 1 ? 'it is' : 'they are'} left out of the totals.</Alert>}
            {hasEntries && (
                <>
                    {data.holdings.length > 0 && <Summary data={data} />}
                    <PageTabs label="Portfolio" options={TABS} value={tab} onChange={setTab} />
                    <div key={tab} className="page-enter">
                        {tab === 'entries' ? <Entries entries={data.entries} onChanged={reload} />
                            : !data.holdings.length ? <p className="py-10 text-center text-sm text-muted">You don't hold anything at the moment.</p>
                                : tab === 'advice' ? <Advice /> : tab === 'holdings' ? <Holdings holdings={data.holdings} total={total} />
                                    : tab === 'spread' ? <Spread holdings={data.holdings} total={total} /> : <Xray />}
                    </div>
                </>
            )}

            {importing && data && <ImportDialog entries={data.entries} onClose={closeImport} onDone={(count) => { closeImport(); toast(`${count} ${count === 1 ? 'fund' : 'funds'} imported`); reload(); }} />}
            {params.get('add') ? <AddFromLink link={params.get('add')} onClose={close} onSaved={saved} /> : adding && <AddEntryDialog onClose={close} onSaved={saved} />}
        </div>
    );
};

export default Portfolio;
