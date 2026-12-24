import { useState } from 'react';
import { ChevronRight, SearchX } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Avatar, EmptyState, LoadError, Return, Section, Skeleton } from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { useDebounced } from '../../hooks/useDebounced';
import { formatCrore, formatMoney, formatNumber, formatPrice } from '../../utils/format';
import { Freshness, HundredDots, Preparing, Question } from './parts';

const NEEDS_KEY = 'finderNeeds';

const HORIZONS = [
    { value: 'months', title: 'Under a year', text: 'I may need it soon' },
    { value: 'short', title: '1 to 3 years', text: 'A trip, a car, a course' },
    { value: 'medium', title: '3 to 5 years', text: 'A down payment' },
    { value: 'long', title: 'Over 5 years', text: 'Retirement, children' }
];
const HOLDING = { months: '6 months', short: '1 year', medium: '3 years', long: '5 years' };

const FALLS = [
    { value: 2, title: '₹98,000', text: 'Hardly any fall' },
    { value: 10, title: '₹90,000', text: 'A small fall' },
    { value: 20, title: '₹80,000', text: 'A medium fall' },
    { value: 35, title: '₹65,000', text: 'A big fall' },
    { value: 100, title: 'Any fall', text: 'I would wait it out' }
];

const AIMS = [
    { value: 'steady', title: 'A smooth ride', text: 'Smallest falls first' },
    { value: 'growth', title: 'More growth', text: 'Highest past growth first' },
    { value: 'tax', title: 'Saving tax', text: 'ELSS, only in the old tax regime' }
];

const readNeeds = () => {
    try {
        return JSON.parse(localStorage.getItem(NEEDS_KEY)) || {};
    } catch {
        return {};
    }
};

const Evidence = ({ evidence, needs }) => (
    <Section title="How this test has done" subtitle={`${formatNumber(evidence.cases, 0)} choices it would have made from ${evidence.from} to ${evidence.to}${evidence.onlyShares ? ', in funds that own shares' : ''}. Funds that have closed are included.`}>
        <div className="grid items-center gap-6 px-4 pb-6 lg:grid-cols-[auto_1fr] lg:gap-10 lg:px-6">
            <div>
                <HundredDots filled={Math.round(evidence.madeMoney)} label={`${Math.round(evidence.madeMoney)} of 100 made money`} />
                <p className="mt-3 text-sm text-muted"><span className="text-lg font-semibold text-text">{Math.round(evidence.madeMoney)} of 100</span> made money over {HOLDING[needs.horizon]}</p>
            </div>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm sm:grid-cols-3">
                {[
                    ['At the worst moment to start', `${Math.round(evidence.worstTime)} of 100`],
                    ...(needs.fall < 100 ? [['Fell further than you allow', `${Math.round(evidence.fellFurther)} of 100`]] : []),
                    ['Half earned over, a year', <Return key="middle" value={evidence.middle} digits={1} />],
                    ['9 of 10 earned at least, a year', <Return key="low" value={evidence.low} digits={1} />],
                    ['1 of 10 earned over, a year', <Return key="high" value={evidence.high} digits={1} />]
                ].map(([label, value]) => <div key={label}><dt className="text-xs text-muted">{label}</dt><dd className="mt-0.5 font-semibold text-text">{value}</dd></div>)}
            </dl>
        </div>
    </Section>
);

const PastRange = ({ past }) => (
    <span className="whitespace-nowrap text-xs text-muted"><Return value={past.low} digits={1} /> to <Return value={past.high} digits={1} /></span>
);

const Group = ({ group, horizon }) => (
    <Section title={group.type} subtitle={`${group.count} ${group.count === 1 ? 'fund fits' : 'funds fit'}. This type usually made ${formatNumber(group.middle, 1)}% ${horizon === 'months' ? 'in 6 months' : 'a year'} and fell ${formatNumber(group.fall, group.fall < 5 ? 1 : 0)}% at worst.`}>
        <ul className="divide-y divide-border">
            {group.funds.map(fund => (
                <li key={fund.code}>
                    <Link to={`/fund/${fund.code}`} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-4 px-4 py-3.5 transition-colors hover:bg-fill lg:grid-cols-[auto_1fr_90px_100px_150px_auto] lg:px-6">
                        <Avatar name={fund.name} />
                        <span className="min-w-0"><span className="block truncate text-sm font-medium text-text">{fund.name}</span>
                            <span className="block truncate text-xs text-muted">Made money in {formatNumber(fund.past.positive, 0)}% of past periods<span className="hidden lg:inline"> • {formatCrore(fund.aum)}{fund.minSip ? ` • SIP from ${formatMoney(fund.minSip)}` : ''}</span></span>
                            <span className="block text-xs text-muted lg:hidden">Fell {formatNumber(fund.fall, 1)}% at worst{fund.expenseRatio !== null && `, costs ${formatNumber(fund.expenseRatio)}% a year`}</span></span>
                        <span className="hidden text-right text-sm lg:block"><span className="block text-xs text-muted">Cost a year</span><span className="tabular-nums">{fund.expenseRatio === null ? '—' : `${formatNumber(fund.expenseRatio)}%`}</span></span>
                        <span className="hidden text-right text-sm lg:block"><span className="block text-xs text-muted">Worst fall</span><span className="tabular-nums text-danger">−{formatNumber(fund.fall, 1)}%</span></span>
                        <span className="hidden text-right text-sm lg:block"><span className="block text-xs text-muted">Usual range</span><PastRange past={fund.past} /></span>
                        <ChevronRight className="h-4 w-4 text-muted" />
                    </Link>
                </li>
            ))}
        </ul>
    </Section>
);

const Etfs = ({ path }) => {
    const { data } = useApi(path);
    if (!data?.etfs.length) return null;
    return (
        <Section title="ETFs that fit" subtitle="Bought on the stock market like a share. The cheapest of each kind that trades enough to be sold easily.">
            <ul className="divide-y divide-border">
                {data.etfs.map(etf => (
                    <li key={etf.symbol}><Link to={`/stock/${encodeURIComponent(etf.symbol)}`} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-4 px-4 py-3 transition-colors hover:bg-fill lg:px-6">
                        <Avatar name={etf.symbol} className="h-9 w-9 text-xs" />
                        <span className="min-w-0"><span className="block truncate text-sm font-medium text-text">{etf.kind} <span className="font-normal text-muted">{etf.symbol}</span></span>
                            <span className="block text-xs text-muted">Usually made {formatNumber(etf.past.middle, 1)}%, fell {formatNumber(etf.fall, 0)}% at worst{etf.expenseRatio !== null && `, costs ${formatNumber(etf.expenseRatio)}%`}</span></span>
                        <span className="text-right text-sm tabular-nums"><span className="block font-medium">{formatPrice(etf.price)}</span><Return value={etf.changePercent} className="text-xs" /></span>
                    </Link></li>
                ))}
            </ul>
        </Section>
    );
};

const Results = ({ needs }) => {
    const query = new URLSearchParams({ horizon: needs.horizon, fall: needs.fall, aim: needs.aim, mode: needs.mode || 'sip', ...(needs.amount > 0 && { amount: needs.amount }) });
    const [preparing, setPreparing] = useState(true);
    const { data, error, loading, reload } = useApi(`/finder/funds?${query}`, { refreshMs: preparing ? 8000 : undefined });
    if (data && Boolean(data.preparing) !== preparing) setPreparing(Boolean(data.preparing));

    if (!data) return error && !loading ? <section className="card"><LoadError error={error} onRetry={reload} /></section> : <><Skeleton className="h-48" /><Skeleton className="h-64" /></>;
    return (
        <div className="space-y-5 lg:space-y-6">
            {data.preparing && <Preparing progress={data.preparing} />}
            <Evidence evidence={data.evidence} needs={needs} />
            {data.matched > 0 ? (
                <>
                    <div>
                        <h2 className="font-display text-2xl font-semibold" data-testid="matched">{formatNumber(data.matched, 0)} of {formatNumber(data.considered, 0)} funds fit</h2>
                        <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-muted">
                            Each made money in at least 90% of past periods like yours {needs.fall < 100 ? ', never fell more than you allow, and belongs to a type whose oldest funds usually didn\'t either' : ''}. {needs.aim === 'steady' ? 'Types further down fell more and earned more. ' : 'Types further down earned less and fell less. '}Within a type, the cheapest come first, not the past winners:
                            in our test, only {data.picking.pastWinners} of 100 past winners among equity funds beat the middle fund of their type afterwards. Funds that bet on one sector and funds of funds are left out.
                        </p>
                    </div>
                    {data.groups.map(group => <Group key={group.type} group={group} horizon={needs.horizon} />)}
                </>
            ) : !data.preparing && (
                <section className="card"><EmptyState icon={SearchX} title="Nothing has done that reliably">
                    {needs.aim === 'tax' ? 'Tax-saving funds invest in shares, so they need at least 3 years and can fall by a third or more. Try a longer time and a bigger fall.'
                        : 'No fund we measured made money 9 times out of 10 over this time without falling more than you allow. Try a longer time or a bigger fall.'}
                </EmptyState></section>
            )}
            {needs.aim !== 'tax' && <Etfs path={`/finder/etfs?${query}`} />}
            <Freshness data={data} />
        </div>
    );
};

const Funds = () => {
    const [needs, setNeeds] = useState(readNeeds);
    const set = (change) => {
        const next = { ...needs, ...change };
        setNeeds(next);
        localStorage.setItem(NEEDS_KEY, JSON.stringify(next));
    };
    const settledAmount = useDebounced(needs.amount, 500);
    const ready = HORIZONS.some(o => o.value === needs.horizon) && FALLS.some(o => o.value === needs.fall) && AIMS.some(o => o.value === needs.aim);

    return (
        <div className="space-y-6 lg:space-y-8">
            <section className="space-y-7" aria-label="Your needs">
                <Question title="How long can the money stay invested?" options={HORIZONS} value={needs.horizon} onChange={(horizon) => set({ horizon })} columns="lg:grid-cols-4" />
                <Question title="If ₹1 lakh shrank for a while, how low could it go before you'd sell?" options={FALLS} value={needs.fall} onChange={(fall) => set({ fall })} columns="lg:grid-cols-5" />
                <Question title="What matters more to you?" options={AIMS} value={needs.aim} onChange={(aim) => set({ aim })} columns="lg:grid-cols-3" />
                <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
                    <label htmlFor="finder-amount">I want to invest (optional) ₹</label>
                    <input id="finder-amount" type="number" inputMode="numeric" min="1" value={needs.amount ?? ''} onChange={(e) => set({ amount: Number(e.target.value) || null })} className="field !w-32 !py-2" />
                    <select aria-label="How often" value={needs.mode || 'sip'} onChange={(e) => set({ mode: e.target.value })} className="cursor-pointer rounded-full border border-border bg-surface px-3.5 py-2 text-text">
                        <option value="sip">every month</option><option value="once">once</option>
                    </select>
                </div>
            </section>
            {ready ? <Results needs={{ ...needs, amount: settledAmount }} />
                : <p className="card px-6 py-10 text-center text-sm text-muted">Answer the three questions to see what fits.</p>}
        </div>
    );
};

export default Funds;
