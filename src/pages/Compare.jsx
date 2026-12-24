import { useMemo, useState } from 'react';
import { GitCompareArrows, Lock, Plus, X } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { BarList } from '../components/charts/Bars';
import LineChart from '../components/charts/LineChart';
import SecurityPicker from '../components/SecurityPicker';
import { EmptyState, LoadError, Modal, PageTitle, Return, RiskMeter, Section, Skeleton, Stars, Tabs } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { useApi } from '../hooks/useApi';
import { useTitle } from '../hooks/useTitle';
import { compareFrom, maxDrawdown, volatility } from '../utils/analytics';
import { formatCrore, formatDate, formatNumber, formatPercent } from '../utils/format';
import { coversPeriod } from '../utils/history';

const MAX_FUNDS = 4;
const PERIODS = ['1Y', '3Y', '5Y', '10Y', 'All'];

const lineColor = (slot) => `var(--series-${slot + 1})`;

const useFund = (code) => {
    const details = useApi(code ? `/funds/${code}` : null);
    const navs = useApi(code ? `/funds/${code}/history` : null);
    return { code, fund: details.data?.fund, history: navs.data?.history, error: details.error || navs.error };
};

const ROWS = [
    ['1 year', ({ fund }) => <Return value={fund.return1y} />, ({ fund }) => fund.return1y, 1],
    ['3 years p.a.', ({ fund }) => <Return value={fund.return3y} />, ({ fund }) => fund.return3y, 1],
    ['5 years p.a.', ({ fund }) => <Return value={fund.return5y} />, ({ fund }) => fund.return5y, 1],
    ['Yearly cost', ({ fund }) => (fund.expenseRatio === null ? '—' : `${formatNumber(fund.expenseRatio)}%`), ({ fund }) => fund.expenseRatio, -1],
    ['Yearly swings (3Y)', ({ swings }) => (swings === null ? '—' : `±${formatNumber(swings, 1)}%`), ({ swings }) => swings, -1],
    ['Deepest fall (5Y)', ({ fall }) => <Return value={fall} digits={1} />, ({ fall }) => fall, 1],
    ['Sharpe ratio', ({ fund }) => formatNumber(fund.ratios?.sharpe), ({ fund }) => fund.ratios?.sharpe, 1],
    ['Rating', ({ fund }) => <Stars rating={fund.rating} />, null],
    ['Risk', ({ fund }) => <RiskMeter risk={fund.risk} />, null],
    ['Fund size', ({ fund }) => formatCrore(fund.aum), null],
    ['Type', ({ fund }) => fund.subCategory, null],
    ['Exit load', ({ fund }) => fund.exitLoad || '—', null]
];

/** Codes with the best value in a row. None when the funds are equal or a value is missing. */
const bestIn = (funds, read, direction) => {
    if (!read) return [];
    const values = funds.map(read);
    if (values.some(value => value === null || value === undefined) || new Set(values).size === 1) return [];
    const best = Math.max(...values.map(value => value * direction));
    return funds.filter(fund => read(fund) * direction === best).map(({ code }) => code);
};

const Overlap = ({ codes, slots }) => {
    const { user } = useAuth();
    const { data, error, loading, reload } = useApi(user?.isPro ? `/funds/overlap?codes=${codes.join(',')}` : null);
    const [selected, setSelected] = useState(0);

    if (!user?.isPro) {
        return (
            <Section title="Do they own the same companies?">
                <div className="flex flex-wrap items-center justify-between gap-4 px-4 pb-5 lg:px-6">
                    <p className="max-w-xl text-sm text-muted">Two funds can hold many of the same shares, so owning both spreads your risk less than it seems. Pro shows how much each pair overlaps, and in which companies.</p>
                    <Link to="/payment" className="button-main"><Lock className="h-4 w-4" /> See overlap with Pro</Link>
                </div>
            </Section>
        );
    }
    const pair = data?.pairs[Math.min(selected, data.pairs.length - 1)];
    const nameOf = (code) => data.funds.find(fund => fund.code === code).name;
    return (
        <Section title="Do they own the same companies?" subtitle="From the latest reported holdings. Shares only.">
            <div className="px-4 pb-5 lg:px-6">
                {!data && (error && !loading ? <LoadError error={error} onRetry={reload} /> : <Skeleton className="h-40" />)}
                {pair && (
                    <>
                        {data.pairs.length > 1 && (
                            <div className="no-scrollbar -mx-1 mb-5 flex gap-2 overflow-x-auto px-1 pb-1">
                                {data.pairs.map((p, i) => (
                                    <button key={`${p.a}-${p.b}`} onClick={() => setSelected(i)} aria-pressed={p === pair} className={`flex items-center gap-2 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm ${p === pair ? 'border-text text-text' : 'border-border text-muted'}`}>
                                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: lineColor(slots[p.a]) }} /><span className="h-2.5 w-2.5 rounded-full" style={{ background: lineColor(slots[p.b]) }} />{formatNumber(p.percent, 0)}% overlap
                                    </button>
                                ))}
                            </div>
                        )}
                        <p className="text-4xl font-semibold tracking-tight">{formatNumber(pair.percent, 1)}%</p>
                        <p className="mt-1 text-sm text-muted">of {nameOf(pair.a)} and {nameOf(pair.b)} is in the same {pair.commonCount} companies.</p>
                        {pair.common.length > 0 && (
                            <div className="mt-6 max-w-2xl"><BarList items={pair.common.slice(0, 10).map(c => ({ key: c.name, name: c.name, percent: Math.min(c.a, c.b), symbol: c.symbol }))}
                                renderName={(item) => (item.symbol ? <Link to={`/stock/${encodeURIComponent(item.symbol)}`} className="hover:text-primary">{item.name}</Link> : item.name)} /></div>
                        )}
                    </>
                )}
            </div>
        </Section>
    );
};

const Compare = () => {
    const [params, setParams] = useSearchParams();
    const [adding, setAdding] = useState(false);
    const [selected, setSelected] = useState('3Y');
    useTitle('Compare funds', 'Put up to four mutual funds side by side: growth, risk, cost and holdings.');

    // An empty place stays empty when a fund is removed, so the others keep their colours
    const places = (params.get('funds') || '').split(',').map(code => (/^\d{1,10}$/.test(code) ? code : null)).slice(0, MAX_FUNDS);
    while (places.length < MAX_FUNDS) places.push(null);
    const loaded = [useFund(places[0]), useFund(places[1]), useFund(places[2]), useFund(places[3])];
    const save = (next) => setParams(next.some(Boolean) ? { funds: next.map(code => code || '').join(',').replace(/,+$/, '') } : {});

    const slots = Object.fromEntries(places.flatMap((code, i) => (code ? [[code, i]] : [])));
    const chosen = loaded.filter(item => item.code);
    const ready = chosen.filter(item => item.fund && item.history?.length > 1);
    const failed = chosen.find(item => item.error && !item.fund);
    const complete = ready.length === chosen.length && ready.length > 0;

    const start = complete ? Math.max(...ready.map(item => item.history[0][0])) : 0;
    const shortest = complete ? ready.find(item => item.history[0][0] === start) : null;
    const periods = shortest ? PERIODS.filter(period => coversPeriod(shortest.history, period)) : [];
    const period = periods.includes(selected) ? selected : periods.at(-1);

    const histories = ready.map(item => item.history);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `histories` is a new list each time, with the same contents
    const lines = useMemo(() => (complete && period ? compareFrom(histories, period) : null), [complete, period, ...histories]);
    const series = lines ? ready.map((item, i) => ({ name: item.fund.name, color: lineColor(slots[item.code]), points: lines[i] })) : [];

    const rows = ready.map(({ code, fund, history }) => ({
        code, fund,
        swings: volatility(history.slice(-252 * 3)),
        fall: maxDrawdown(history.slice(-252 * 5))?.percent ?? null
    }));

    return (
        <div className="space-y-5 lg:space-y-6">
            <PageTitle title="Compare funds" action={places.includes(null) && chosen.length > 0 && <button onClick={() => setAdding(true)} className="button-main"><Plus className="h-4 w-4" /> Add a fund</button>}>
                Up to {MAX_FUNDS} side by side, on the same dates
            </PageTitle>

            {!chosen.length && <div className="card"><EmptyState icon={GitCompareArrows} title="Pick two funds to start" action={<button onClick={() => setAdding(true)} className="button-main"><Plus className="h-4 w-4" /> Add a fund</button>}>See their growth, costs, falls and what they own next to each other.</EmptyState></div>}
            {failed && <div className="card"><LoadError error={failed.error} /></div>}

            {chosen.length > 0 && (
                <ul className="flex flex-wrap gap-2">
                    {chosen.map(({ code, fund }) => (
                        <li key={code} className="flex items-center gap-2 rounded-full border border-border bg-surface py-1.5 pl-4 pr-1.5 text-sm">
                            <span className="h-2.5 w-2.5 rounded-full" style={{ background: lineColor(slots[code]) }} />
                            {fund ? <Link to={`/fund/${code}`} className="font-medium text-text hover:text-primary">{fund.name}</Link> : <span className="text-muted">{failed ? code : 'Loading...'}</span>}
                            <button onClick={() => save(places.map(c => (c === code ? null : c)))} aria-label={`Remove ${fund?.name || code}`} className="rounded-full p-1.5 text-muted hover:bg-fill hover:text-text"><X className="h-3.5 w-3.5" /></button>
                        </li>
                    ))}
                </ul>
            )}

            {chosen.length > 0 && !failed && (
                <Section title="Growth" subtitle={complete && period === 'All' ? `Since ${formatDate(start * 1000)}, when the newest of them started` : null}
                    action={periods.length > 0 && <Tabs small label="Period" value={period} onChange={setSelected} options={periods.map(value => ({ value, label: value }))} />}>
                    <div className="px-3 pb-5 lg:px-6">
                        {series.length ? <LineChart key={`${period}-${series.length}`} series={series} height={340} baseline={0} measure={false} format={(value) => formatPercent(value, 1)} formatAxis={(value) => `${formatNumber(value, 0)}%`} label={`Growth over ${period}`} />
                            : complete ? <p className="py-16 text-center text-sm text-muted">These funds don't share a full year of prices yet.</p> : <Skeleton className="h-[340px]" />}
                    </div>
                </Section>
            )}

            {complete && (
                <Section title="Side by side" subtitle={rows.length > 1 ? 'The best value in a row is highlighted' : null}>
                    <div className="overflow-x-auto">
                        <table className={`w-full table-fixed text-left text-sm ${rows.length > 2 ? 'min-w-[640px]' : 'min-w-[420px]'}`}>
                            <thead><tr className="border-b border-border"><th className="w-32 px-4 py-3 lg:w-52 lg:px-6"><span className="sr-only">Figure</span></th>
                                {rows.map(({ code, fund }) => <th key={code} className="px-3 py-3 align-bottom font-medium"><span className="mb-1.5 block h-1 w-8 rounded" style={{ background: lineColor(slots[code]) }} />{fund.name}</th>)}</tr></thead>
                            <tbody className="divide-y divide-border">
                                {ROWS.map(([label, show, read, direction]) => {
                                    const best = rows.length > 1 ? bestIn(rows, read, direction) : [];
                                    return (
                                        <tr key={label}><th className="px-4 py-3 font-normal text-muted lg:px-6">{label}</th>
                                            {rows.map(row => <td key={row.code} className="px-3 py-3 tabular-nums"><span className={best.includes(row.code) ? 'rounded-md bg-primary/15 px-2 py-1 font-semibold' : ''}>{show(row)}</span></td>)}</tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </Section>
            )}
            {complete && rows.length > 1 && <Overlap key={rows.map(row => row.code).join()} codes={rows.map(row => row.code)} slots={slots} />}

            {adding && (
                <Modal title="Add a fund" onClose={() => setAdding(false)}>
                    <SecurityPicker autoFocus types={['mf']} label="Find a fund" placeholder="Search by fund name" onPick={({ itemId }) => {
                        if (!places.includes(itemId)) save(places.map((code, i) => (i === places.indexOf(null) ? itemId : code)));
                        setAdding(false);
                    }} />
                </Modal>
            )}
        </div>
    );
};

export default Compare;
