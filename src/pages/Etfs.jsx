import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Pagination from '../components/Pagination';
import { Avatar, LoadError, PageTitle, Return, SearchInput, Select, Skeleton } from '../components/ui';
import { useApi } from '../hooks/useApi';
import { useTitle } from '../hooks/useTitle';
import { formatNumber, formatPrice, formatUpdated } from '../utils/format';
import { matchesWords, sortBy } from '../utils/sort';

const PAGE_SIZE = 50;

const SORTS = [
    { key: 'valueTraded', label: 'Most traded' },
    { key: 'return1y', label: 'Best 1 year return' },
    { key: 'changePercent', label: 'Biggest gain today' },
    { key: 'expenseRatio', label: 'Lowest cost', ascending: true },
    { key: 'name', label: 'Name', ascending: true }
];

const Etfs = () => {
    const { data, error, loading, reload } = useApi('/market/etfs', { refreshMs: 60 * 1000 });
    const [query, setQuery] = useState('');
    const [assetClass, setAssetClass] = useState('');
    const [sortKey, setSortKey] = useState('valueTraded');
    const [page, setPage] = useState(1);

    useTitle('ETFs', 'Gold, silver, index and other ETFs in India, with live prices, returns and yearly cost.');

    const change = (setter) => (value) => {
        setter(value);
        setPage(1);
    };

    const classes = useMemo(() => [...new Set((data?.etfs || []).map(etf => etf.assetClass).filter(Boolean))].sort(), [data]);
    const etfs = useMemo(() => {
        const matches = (data?.etfs || []).filter(etf =>
            (!query.trim() || matchesWords(`${etf.name} ${etf.symbol} ${etf.focus || ''}`, query.trim()))
            && (!assetClass || etf.assetClass === assetClass));
        return sortBy(matches, sortKey, SORTS.find(s => s.key === sortKey).ascending);
    }, [data, query, assetClass, sortKey]);

    return (
        <div className="space-y-5">
            <PageTitle title="ETFs">{data ? `${data.etfs.length} exchange traded funds on NSE • Up to 15 min delayed • ${formatUpdated(data.updatedAt)}` : 'Loading ETFs...'}</PageTitle>

            <div className="flex flex-wrap items-center gap-2">
                <SearchInput label="Search ETFs" placeholder="Search by name or symbol" className="min-w-[230px] flex-1" value={query} onChange={(e) => change(setQuery)(e.target.value)} />
                <Select label="All types" value={assetClass} onChange={change(setAssetClass)}>{classes.map(name => <option key={name}>{name}</option>)}</Select>
                <select aria-label="Sort by" value={sortKey} onChange={(e) => change(setSortKey)(e.target.value)} className="cursor-pointer rounded-full border border-border bg-surface px-3.5 py-2 text-sm text-text">
                    {SORTS.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
                </select>
            </div>

            <div className="card overflow-hidden">
                {!data && error && !loading && <LoadError error={error} onRetry={reload} />}
                {!data && (loading || !error) && (
                    <div className="p-3 space-y-3">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-12" />)}</div>
                )}
                {data && !etfs.length && <p className="p-10 text-center text-muted text-sm">No ETFs found.</p>}
                <div className="divide-y divide-border">
                    {etfs.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(etf => (
                        <Link key={etf.ticker} to={`/stock/${encodeURIComponent(etf.symbol)}`} className="flex items-center gap-3 lg:gap-6 px-4 py-3 hover:bg-fill transition-colors">
                            <Avatar name={etf.name} />
                            <span className="flex-1 min-w-0">
                                <span className="flex items-center gap-2">
                                    <span className="text-sm font-semibold text-text">{etf.symbol}</span>
                                    {etf.focus && <span className="truncate rounded-full bg-fill px-2 py-0.5 text-xs text-muted">{etf.focus}</span>}
                                </span>
                                <span className="block text-xs text-muted truncate mt-0.5">{etf.name}</span>
                            </span>
                            <span className="hidden md:block w-20 text-right text-xs text-muted">Cost<br />
                                <span className="text-sm text-text">{etf.expenseRatio === null ? '—' : `${formatNumber(etf.expenseRatio)}%`}</span>
                            </span>
                            <span className="hidden sm:block w-20 text-right text-xs text-muted">1 year<br /><Return value={etf.return1y} className="text-sm" /></span>
                            <span className="w-24 text-right">
                                <span className="block text-sm font-semibold text-text tabular-nums">{formatPrice(etf.price)}</span>
                                <Return value={etf.changePercent} className="text-xs" />
                            </span>
                        </Link>
                    ))}
                </div>
                <Pagination page={page} pageSize={PAGE_SIZE} total={etfs.length} onChange={(next) => { setPage(next); window.scrollTo(0, 0); }} />
            </div>
        </div>
    );
};

export default Etfs;
