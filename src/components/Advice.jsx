import { Link } from 'react-router-dom';
import { useApi } from '../hooks/useApi';
import { Freshness, Preparing, Verdict } from '../pages/finder/parts';
import { formatMoney } from '../utils/format';
import { LoadError, Return, Section, Skeleton } from './ui';

const ORDER = ['review', 'add', 'keep', 'unrated'];

/** What to do with each investment someone has */
const Advice = () => {
    const { data, error, loading, reload } = useApi('/finder/holdings');
    if (!data) return error && !loading ? <section className="card"><LoadError error={error} onRetry={reload} /></section> : <Skeleton className="h-80" />;
    const items = [...data.holdings].sort((a, b) => ORDER.indexOf(a.verdict) - ORDER.indexOf(b.verdict) || b.current - a.current);
    const pathOf = ({ type, itemId }) => `/${type === 'mf' ? 'fund' : 'stock'}/${encodeURIComponent(itemId)}`;
    return (
        <div className="space-y-5">
            {data.preparing && <Preparing progress={data.preparing} />}
            <Section title="What to do with each" subtitle="Funds are ranked against their type, and shares rated for a year or more" action={<Link to="/finder" className="link text-sm">Plan new money</Link>}>
                <ul className="divide-y divide-border border-t border-border" data-testid="advice">
                    {items.map(item => (
                        <li key={item.type + item.itemId}><Link to={pathOf(item)} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-4 transition-colors hover:bg-fill lg:grid-cols-[1fr_9rem_6rem] lg:px-6">
                            <span className="min-w-0"><span className="block truncate text-sm font-medium text-text">{item.name}</span><span className="block text-xs leading-relaxed text-muted">{item.why}</span></span>
                            <span className="hidden text-right text-sm tabular-nums lg:block"><span className="block font-medium">{formatMoney(item.current)}</span><Return value={item.gainPercent} className="text-xs" /></span>
                            <span className="justify-self-end"><Verdict value={item.verdict} /></span>
                        </Link></li>
                    ))}
                </ul>
                <p className="border-t border-border px-4 py-4 text-sm leading-relaxed text-muted lg:px-6">Review doesn't mean sell today. Selling can cost tax and an exit fee, and a rating can change. If it stays low for a few months, moving on makes sense.</p>
            </Section>
            <Freshness data={data} />
        </div>
    );
};

export default Advice;
