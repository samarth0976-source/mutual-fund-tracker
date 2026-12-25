import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import SignInLink from '../../components/SignInLink';
import { Alert, Avatar, Badge, LoadError, Return, Section, Skeleton } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useApi } from '../../hooks/useApi';
import { useDebounced } from '../../hooks/useDebounced';
import { formatMoney, formatNumber } from '../../utils/format';
import { Freshness, Preparing, Question } from './parts';

const NEEDS_KEY = 'finderNeeds';

const HORIZONS = [
    { value: 'months', title: 'Under a year', text: 'I may need it soon' },
    { value: 'short', title: '1 to 3 years', text: 'A trip, a car, a course' },
    { value: 'medium', title: '3 to 5 years', text: 'A down payment' },
    { value: 'long', title: 'Over 5 years', text: 'Retirement, children' }
];
const HOLDING = { months: '6 months', short: 'a year', medium: '3 years', long: '5 years' };
const FALLS = [
    { value: 2, title: '₹98,000', text: 'Hardly any fall' },
    { value: 10, title: '₹90,000', text: 'A small fall' },
    { value: 20, title: '₹80,000', text: 'A medium fall' },
    { value: 35, title: '₹65,000', text: 'A big fall' },
    { value: 100, title: 'Any fall', text: 'I would wait it out' }
];
const AIMS = [
    { value: 'steady', title: 'Few bad years', text: 'The best result in bad times' },
    { value: 'growth', title: 'More growth', text: 'The best usual result' },
    { value: 'tax', title: 'Saving tax', text: 'ELSS, only in the old tax regime' }
];

// The series colours are checked to be told apart, also by people who don't see all colours
const KINDS = {
    large: ['Large companies', 'var(--series-1)'], mid: ['Mid-sized companies', 'var(--series-2)'], shares: ['Single shares', '#8b5cf6'],
    gold: ['Gold', 'var(--series-3)'], bonds: ['Bonds', 'var(--series-4)'], cash: ['Cash funds', 'var(--border)']
};

const readNeeds = () => {
    try {
        return JSON.parse(localStorage.getItem(NEEDS_KEY)) || {};
    } catch {
        return {};
    }
};

const pathOf = (item) => `/${item.type === 'mf' ? 'fund' : 'stock'}/${encodeURIComponent(item.itemId)}`;

const Bar = ({ parts }) => (
    <div className="flex h-4 gap-0.5 overflow-hidden rounded-full">
        {parts.map(([kind, share]) => share > 0 && <span key={kind} title={`${KINDS[kind][0]} ${Math.round(share)}%`} className="transition-[width] duration-500" style={{ width: `${share}%`, background: KINDS[kind][1] }} />)}
    </div>
);

const Item = ({ item, monthly }) => (
    <li>
        <Link to={pathOf(item)} className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-x-3 px-4 py-4 transition-colors hover:bg-fill lg:gap-x-4 lg:px-6">
            <Avatar name={item.name} />
            <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-xs text-muted"><span className="h-2 w-2 flex-shrink-0 rounded-sm" style={{ background: KINDS[item.kind][1] }} />{KINDS[item.kind][0]}{item.owned && <Badge tone="primary">You own it</Badge>}</span>
                <span className="mt-0.5 block text-sm font-medium text-text">{item.name}</span>
                <span className="block text-xs text-muted">{item.why || item.share?.reasons[0]}.{item.fall ? ` Fell ${formatNumber(item.fall, 0)}% at worst.` : ''}</span>
            </span>
            <span className="text-right"><span className="block font-semibold tabular-nums text-text">{formatMoney(item.amount)}</span><span className="text-xs text-muted">{item.units ? `${formatNumber(item.units, 0)} ${item.type === 'etf' ? (item.units === 1 ? 'unit' : 'units') : item.units === 1 ? 'share' : 'shares'}` : monthly ? 'a month' : 'once'}</span></span>
            <ChevronRight className="h-4 w-4 text-muted" />
        </Link>
        {item.others?.length > 0 && <p className="-mt-1.5 px-4 pb-3 pl-[4.25rem] text-xs text-muted lg:pl-[5.25rem]">Also good: {item.others.map((other, i) => <span key={other.itemId}>{i > 0 && ', '}<Link to={pathOf(other)} className="link">{other.name}</Link></span>)}</p>}
    </li>
);

const History = ({ plan, horizon }) => {
    const { mix, from, to } = plan;
    return (
        <Section title="How this split has done" subtitle={`Every possible start from ${from} to ${to}, with the crashes of 2008 and 2020`}>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-5 px-4 pb-5 text-sm sm:grid-cols-3 lg:grid-cols-5 lg:px-6">
                {[
                    [`Made money over ${HOLDING[horizon]}`, `${formatNumber(mix.positive, 0)} of 100`],
                    [horizon === 'months' ? 'Usual result' : 'Usual result, a year', <Return key="m" value={mix.middle} digits={1} />],
                    ['In bad times', <Return key="l" value={mix.low} digits={1} />],
                    ['Worst of all', <Return key="w" value={mix.worst} digits={1} />],
                    ['Deepest fall on the way', <Return key="f" value={-mix.fall} digits={1} />]
                ].map(([label, value]) => <div key={label}><dt className="text-xs text-muted">{label}</dt><dd className="mt-0.5 text-lg font-semibold text-text">{value}</dd></div>)}
            </dl>
            <p className="px-4 pb-5 text-sm leading-relaxed text-muted lg:px-6">
                A fair test: choosing the same way with prices up to 2016 only gave a split that then made money {formatNumber(mix.test.positive, 0)} times out of 100 and fell {formatNumber(mix.test.fall, 1)}% at worst.
                This is for the split, before tax, using the average fund of each kind{plan.items.some(i => i.kind === 'shares') ? '. The single shares are not part of it, and can fall much more' : ''}. Put the split back in place once a year.
            </p>
        </Section>
    );
};

const Result = ({ needs, user }) => {
    const query = new URLSearchParams({ horizon: needs.horizon, fall: needs.fall, aim: needs.aim, amount: needs.amount, mode: needs.mode || 'once', ...(needs.shares && { shares: 1 }), ...(needs.alone && { portfolio: 0 }) });
    const [waiting, setWaiting] = useState(false);
    const { data, error, loading, reload } = useApi(`/finder/plan?${query}`, { refreshMs: waiting ? 8000 : undefined });
    if (data && !data.items !== waiting) setWaiting(!data.items);

    if (!data) {
        if (error?.status === 400) return <Alert>{error.message}.</Alert>;
        return error && !loading ? <section className="card"><LoadError error={error} onRetry={reload} /></section> : <><Skeleton className="h-80" /><Skeleton className="h-48" /></>;
    }
    if (!data.items) return <Preparing progress={data.preparing} />;

    const total = data.items.reduce((sum, item) => sum + item.amount, 0) || 1;
    const parts = Object.keys(KINDS).map(kind => [kind, (data.items.filter(item => item.kind === kind).reduce((sum, item) => sum + item.amount, 0) / total) * 100]);
    const monthly = needs.mode === 'sip';
    const usesPortfolio = data.owned && !needs.alone;
    return (
        <div className="space-y-5 lg:space-y-6">
            <Section title={`Put ${formatMoney(total)}${monthly ? ' a month' : ''} here`} subtitle={usesPortfolio ? 'Chosen so that it fits together with what you already own' : null}>
                <div className="px-4 pb-4 lg:px-6"><Bar parts={parts} /></div>
                <ul className="divide-y divide-border border-t border-border" data-testid="plan">{data.items.map(item => <Item key={item.type + item.itemId} item={item} monthly={monthly} />)}</ul>
                {data.items.some(item => item.type !== 'mf') && <p className="border-t border-border px-4 py-3 text-xs text-muted lg:px-6">Shares and ETFs need a demat account. {data.items.some(item => item.kind === 'gold') && 'Without one, a "gold fund" from any large fund house does the same. '}Funds are direct plans, which you can buy in any app or from the fund house.</p>}
            </Section>
            {needs.shares && !data.items.some(item => item.kind === 'shares') && <p className="rounded-2xl border border-border px-5 py-4 text-sm text-muted">There are no single shares in this plan, because it needs at least five of them at ₹5,000 each. One or two would be a gamble. If you already own many smaller companies, we only add large ones.</p>}
            {data.owned && (
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border px-5 py-4 text-sm">
                    <div className="min-w-0 flex-1"><p className="text-text">You already have {formatMoney(data.ownedTotal)}</p><div className="mt-2 max-w-md"><Bar parts={Object.entries(data.owned)} /></div>
                        <p className="mt-2 text-xs text-muted">{Object.entries(data.owned).filter(([, share]) => share > 0).map(([kind, share]) => `${KINDS[kind][0]} ${share}%`).join(', ')}</p></div>
                    <Link to="/portfolio?tab=advice" className="button-quiet">See what to do with each</Link>
                </div>
            )}
            {user && (data.owned || needs.alone) && <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-muted"><input type="checkbox" checked={!needs.alone} onChange={(e) => needs.setAlone(!e.target.checked)} className="h-4 w-4 accent-primary" /> Count what I already own</label>}
            {!user && <p className="rounded-2xl bg-primary/10 px-5 py-4 text-sm text-text">Already investing? <SignInLink to="/signup" className="link">Create a free account</SignInLink> and add your portfolio. The plan then fills the gaps instead of buying more of the same.</p>}
            <History plan={data} horizon={needs.horizon} />
            <Freshness data={data} />
        </div>
    );
};

const Plan = () => {
    const { user } = useAuth();
    const [needs, setNeeds] = useState(() => ({ amount: 10000, mode: 'sip', ...readNeeds() }));
    const set = (change) => {
        const next = { ...needs, ...change };
        setNeeds(next);
        localStorage.setItem(NEEDS_KEY, JSON.stringify(next));
    };
    const amount = useDebounced(needs.amount, 500);
    const ready = HORIZONS.some(o => o.value === needs.horizon) && FALLS.some(o => o.value === needs.fall) && AIMS.some(o => o.value === needs.aim) && amount > 0;
    const canUseShares = ['medium', 'long'].includes(needs.horizon) && needs.fall >= 35 && needs.aim !== 'tax' && needs.mode === 'once';

    return (
        <div className="space-y-6 lg:space-y-8">
            <section className="space-y-7" aria-label="Your needs">
                <div className="flex flex-wrap items-center gap-3">
                    <label htmlFor="finder-amount" className="font-display text-lg font-semibold text-text">I want to invest ₹</label>
                    <input id="finder-amount" type="number" inputMode="numeric" min="500" value={needs.amount ?? ''} onChange={(e) => set({ amount: Number(e.target.value) || null })} className="field !w-36 !py-2 text-lg font-semibold" />
                    <select aria-label="How often" value={needs.mode} onChange={(e) => set({ mode: e.target.value })} className="cursor-pointer rounded-full border border-border bg-surface px-4 py-2.5 text-text">
                        <option value="sip">every month</option><option value="once">once</option>
                    </select>
                </div>
                <Question title="How long can the money stay invested?" options={HORIZONS} value={needs.horizon} onChange={(horizon) => set({ horizon })} columns="lg:grid-cols-4" />
                <Question title="If ₹1 lakh shrank for a while, how low could it go before you'd sell?" options={FALLS} value={needs.fall} onChange={(fall) => set({ fall })} columns="lg:grid-cols-5" />
                <Question title="What matters more to you?" options={AIMS} value={needs.aim} onChange={(aim) => set({ aim })} columns="lg:grid-cols-3" />
                {canUseShares && <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm text-text"><input type="checkbox" checked={Boolean(needs.shares)} onChange={(e) => set({ shares: e.target.checked })} className="h-4 w-4 accent-primary" /> Put a quarter of the company part into single shares we rate Buy</label>}
            </section>
            {ready ? <Result needs={{ ...needs, amount, shares: canUseShares && needs.shares, setAlone: (alone) => set({ alone }) }} user={user} />
                : <p className="card px-6 py-10 text-center text-sm text-muted">Answer the questions to get your plan.</p>}
        </div>
    );
};

export default Plan;
