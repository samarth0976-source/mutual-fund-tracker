import { useState } from 'react';
import { ChevronDown, History } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState, LoadError, Return, Section, Skeleton } from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { formatDate } from '../../utils/format';

const Week = ({ week }) => {
    const [open, setOpen] = useState(false);
    return (
        <li>
            <button onClick={() => setOpen(!open)} aria-expanded={open} className="grid w-full grid-cols-[1fr_auto_auto_auto] items-center gap-4 px-4 py-3 text-left text-sm hover:bg-fill lg:px-6">
                <span><span className="block font-medium text-text">{formatDate(week.date)}</span><span className="text-xs text-muted">{week.up} of {week.items.length} are up since</span></span>
                <span className="text-right"><span className="block text-xs text-muted">Average</span><Return value={week.average} /></span>
                <span className="text-right"><span className="block text-xs text-muted">NIFTY 50</span><Return value={week.nifty} /></span>
                <ChevronDown className={`h-4 w-4 text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
            {open && (
                <ul className="grid gap-x-8 border-t border-border bg-fill px-4 py-3 text-sm sm:grid-cols-2 lg:px-6">
                    {[...week.items].sort((a, b) => (b.change ?? -Infinity) - (a.change ?? -Infinity)).map(item => (
                        <li key={item.itemId} className="flex justify-between gap-4 py-1"><Link to={`/${item.type === 'mf' ? 'fund' : 'stock'}/${encodeURIComponent(item.itemId)}`} className="truncate text-muted hover:text-text">{item.name}</Link><Return value={item.change} /></li>
                    ))}
                </ul>
            )}
        </li>
    );
};

const Record = () => {
    const { data, error, loading, reload } = useApi('/finder/record');
    if (!data) return error && !loading ? <section className="card"><LoadError error={error} onRetry={reload} /></section> : <Skeleton className="h-80" />;
    const lists = data.lists.filter(list => list.weeks.length);
    return (
        <div className="space-y-6">
            <p className="max-w-3xl text-sm leading-relaxed text-muted">Every week we save what we suggest in five lists, before anyone knows how they turn out. They are never changed or removed, so you can see for yourself whether it works. Give it months, not days. Dividends aren't counted.</p>
            {!lists.length && <section className="card"><EmptyState icon={History} title="The first lists are being saved">Come back in a few minutes. Results start from then.</EmptyState></section>}
            {lists.map(list => <Section key={list.id} title={list.label} subtitle={list.ended ? 'We no longer make this list' : null}><ul className="divide-y divide-border border-t border-border">{list.weeks.map(week => <Week key={week.date} week={week} />)}</ul></Section>)}
        </div>
    );
};

export default Record;
