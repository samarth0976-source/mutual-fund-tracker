import { useMemo, useState } from 'react';
import { GitCompareArrows, X } from 'lucide-react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import Pagination from '../components/Pagination';
import SortHeader from '../components/SortHeader';
import { Avatar, Chip, LoadError, PageTitle, Return, RiskMeter, SearchInput, Select, Skeleton, Stars } from '../components/ui';
import { useApi } from '../hooks/useApi';
import { useTitle } from '../hooks/useTitle';
import { formatCrore, formatNumber, formatUpdated } from '../utils/format';
import { matchesWords, sortBy } from '../utils/sort';

const PAGE_SIZE = 50;
const HIGH_RETURN = 20;
const RISKS = ['Very Low', 'Low', 'Moderate', 'High', 'Very High'];

// "cat" is a category such as "Equity", one type in it such as "Equity/Mid Cap", or "index"
const QUICK_FILTERS = [
    { label: 'Large Cap', param: 'cat', value: 'Equity/Large Cap' },
    { label: 'Mid Cap', param: 'cat', value: 'Equity/Mid Cap' },
    { label: 'Small Cap', param: 'cat', value: 'Equity/Small Cap' },
    { label: 'Flexi Cap', param: 'cat', value: 'Equity/Flexi Cap' },
    { label: 'Index', param: 'cat', value: 'index' },
    { label: 'Gold & Silver', param: 'cat', value: 'Commodities' },
    { label: '4+ Stars', param: 'rating', value: '4' },
    { label: `1Y above ${HIGH_RETURN}%`, param: 'high', value: '1' }
];

const COLUMNS = [
    { field: 'return1y', label: '1Y' },
    { field: 'return3y', label: '3Y p.a.' },
    { field: 'return5y', label: '5Y p.a.' },
    { field: 'aum', label: 'Size' }
];

const inCategory = (fund, filter) => {
    if (filter === 'index') return fund.isIndex;
    const [category, ...rest] = filter.split('/');
    return fund.category === category && (!rest.length || fund.subCategory === rest.join('/'));
};

const MAX_COMPARED = 4;

const CompareTray = ({ funds, onRemove, onClear }) => (
    <div className="pop-in fixed inset-x-3 bottom-[5.5rem] z-30 mx-auto flex max-w-3xl flex-wrap items-center gap-2 rounded-3xl border border-border bg-surface p-3 shadow-float lg:bottom-6" role="region" aria-label="Funds to compare">
        <div className="flex min-w-0 flex-1 flex-wrap gap-2">
            {funds.map(fund => (
                <span key={fund.code} className="flex max-w-[11rem] items-center gap-1 rounded-full bg-fill py-1 pl-3 pr-1 text-xs text-text">
                    <span className="truncate">{fund.name}</span>
                    <button onClick={() => onRemove(fund)} aria-label={`Don't compare ${fund.name}`} className="rounded-full p-1 text-muted hover:text-text"><X className="h-3 w-3" /></button>
                </span>
            ))}
        </div>
        <button onClick={onClear} className="px-2 text-sm text-muted hover:text-text">Clear</button>
        {funds.length > 1
            ? <Link to={`/compare?funds=${funds.map(fund => fund.code).join(',')}`} className="button-main"><GitCompareArrows className="h-4 w-4" /> Compare {funds.length}</Link>
            : <span className="px-2 text-sm text-muted">Pick one more</span>}
    </div>
);

const Market = () => {
    const [params, setParams] = useSearchParams();
    const navigate = useNavigate();
    const { data, error, loading, reload } = useApi('/funds');
    const [compared, setCompared] = useState([]);
    useTitle('Mutual funds', 'Compare every direct growth mutual fund in India by return, cost, rating and risk.');
    // What is being typed. The address updates slightly later, which would otherwise drop characters.
    const [draft, setDraft] = useState(null);

    // Filters live in the address, so the back button and shared links keep them
    const get = (name) => params.get(name) || '';
    const [query, cat, risk, rating, house, high] = ['q', 'cat', 'risk', 'rating', 'house', 'high'].map(get);
    const sort = { key: COLUMNS.some(c => c.field === get('sort')) ? get('sort') : 'return1y', ascending: get('order') === 'asc' };

    const update = (changes, options) => setParams(current => {
        const next = new URLSearchParams(current);
        next.delete('page');
        for (const [name, value] of Object.entries(changes)) {
            if (value) next.set(name, value);
            else next.delete(name);
        }
        return next;
    }, options);

    const options = useMemo(() => {
        const categories = {};
        const houses = new Set();
        for (const fund of data?.funds || []) {
            (categories[fund.category] ||= new Set()).add(fund.subCategory);
            if (fund.fundHouse) houses.add(fund.fundHouse);
        }
        return {
            categories: Object.entries(categories).map(([name, types]) => [name, [...types].sort()]).sort(),
            houses: [...houses].sort()
        };
    }, [data]);

    const funds = useMemo(() => {
        const matches = (data?.funds || []).filter(fund =>
            (!query.trim() || matchesWords(`${fund.name} ${fund.fundHouse}`, query.trim()))
            && (!cat || inCategory(fund, cat))
            && (!risk || fund.risk === risk)
            && (!rating || fund.rating >= Number(rating))
            && (!house || fund.fundHouse === house)
            && (!high || fund.return1y > HIGH_RETURN));
        return sortBy(matches, sort.key, sort.ascending);
    }, [data, query, cat, risk, rating, house, high, sort.key, sort.ascending]);

    // Old links to the ETF tab
    if (params.get('tab') === 'etf') return <Navigate to="/etf" replace />;

    const lastPage = Math.max(1, Math.ceil(funds.length / PAGE_SIZE));
    const page = Math.min(lastPage, Math.max(1, Math.floor(Number(get('page'))) || 1));
    const visible = funds.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    const filtered = [query, cat, risk, rating, house, high].some(Boolean);

    const changeSort = (field) => update({ sort: field, order: sort.key === field && !sort.ascending ? 'asc' : '' });
    const changePage = (next) => {
        update({ page: next > 1 ? String(next) : '' });
        window.scrollTo(0, 0);
    };

    const toggleCompared = (fund) => setCompared(current => (current.some(f => f.code === fund.code)
        ? current.filter(f => f.code !== fund.code) : [...current, fund].slice(-MAX_COMPARED)));
    const isCompared = (fund) => compared.some(f => f.code === fund.code);

    return (
        <div className="space-y-5">
            <PageTitle title="Mutual funds">
                {data ? `${formatNumber(data.funds.length, 0)} direct growth plans • Updated ${formatUpdated(data.updatedAt)}` : 'Loading funds...'}
            </PageTitle>

            <SearchInput label="Search mutual funds" placeholder="Search by fund or fund house" value={draft ?? query}
                onChange={(e) => { setDraft(e.target.value); update({ q: e.target.value }, { replace: true }); }} onBlur={() => setDraft(null)} />

            <div className="flex flex-wrap items-center gap-2">
                <Select label="Category" value={cat} onChange={(value) => update({ cat: value })}>
                    <option value="index">Index funds</option>
                    {options.categories.map(([name, types]) => (
                        <optgroup key={name} label={name}>
                            <option value={name}>All {name}</option>
                            {types.map(type => <option key={type} value={`${name}/${type}`}>{type}</option>)}
                        </optgroup>
                    ))}
                </Select>
                <Select label="Risk" value={risk} onChange={(value) => update({ risk: value })}>
                    {RISKS.map(value => <option key={value}>{value}</option>)}
                </Select>
                <Select label="Rating" value={rating} onChange={(value) => update({ rating: value })}>
                    {[5, 4, 3, 2].map(value => <option key={value} value={value}>{value === 5 ? '5 stars' : `${value}+ stars`}</option>)}
                </Select>
                <Select label="Fund house" value={house} onChange={(value) => update({ house: value })}>
                    {options.houses.map(value => <option key={value}>{value}</option>)}
                </Select>
            </div>

            <div className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 lg:mx-0 lg:flex-wrap lg:px-0">
                {QUICK_FILTERS.map(({ label, param, value }) => (
                    <Chip key={label} active={get(param) === value} onClick={() => update({ [param]: get(param) === value ? '' : value })}>{label}</Chip>
                ))}
                {filtered && <button onClick={() => setParams({})} className="link whitespace-nowrap px-2 text-sm">Clear all</button>}
            </div>

            <div className="card overflow-hidden">
                {!data && error && !loading && <LoadError error={error} onRetry={reload} />}
                {!data && (loading || !error) && (
                    <div className="p-3 space-y-3">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-11" />)}</div>
                )}
                {data && (
                    <>
                        <div className="px-4 py-3 text-sm text-muted border-b border-border" role="status">
                            {funds.length.toLocaleString('en-IN')} {funds.length === 1 ? 'fund' : 'funds'}{filtered ? ' found' : ''}
                        </div>
                        {!funds.length && <p className="p-10 text-center text-muted text-sm">No funds match these filters.</p>}

                        {/* Phones */}
                        <div className="lg:hidden divide-y divide-border">
                            {visible.map(fund => (
                                <Link key={fund.code} to={`/fund/${fund.code}`} className="flex items-center gap-3 p-3.5 active:bg-fill">
                                    <Avatar name={fund.name} />
                                    <span className="flex-1 min-w-0">
                                        <span className="block text-sm font-medium text-text truncate">{fund.name}</span>
                                        <span className="flex items-center gap-2 text-xs text-muted">{fund.subCategory} <Stars rating={fund.rating} /></span>
                                    </span>
                                    <span className="text-right">
                                        <Return value={fund[sort.key === 'aum' ? 'return1y' : sort.key]} className="text-sm" />
                                        <span className="block text-xs text-muted">{COLUMNS.find(c => c.field === (sort.key === 'aum' ? 'return1y' : sort.key)).label}</span>
                                    </span>
                                </Link>
                            ))}
                        </div>

                        {/* Larger screens */}
                        {funds.length > 0 && (
                            <table className="hidden lg:table w-full text-left">
                                <thead>
                                    <tr className="border-b border-border text-xs text-muted">
                                        <th className="w-10 py-3 pl-4"><span className="sr-only">Compare</span></th>
                                        <th className="px-4 py-3 font-medium">Fund</th>
                                        {COLUMNS.map(column => <SortHeader key={column.field} {...column} sort={sort} onSort={changeSort} />)}
                                        <th className="px-4 py-3 font-medium text-center">Rating</th>
                                        <th className="px-4 py-3 font-medium">Risk</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border text-sm">
                                    {visible.map(fund => (
                                        <tr key={fund.code} onClick={() => navigate(`/fund/${fund.code}`)} className="cursor-pointer transition-colors hover:bg-fill">
                                            <td className="py-3 pl-4" onClick={(e) => e.stopPropagation()}>
                                                <input type="checkbox" checked={isCompared(fund)} onChange={() => toggleCompared(fund)} aria-label={`Compare ${fund.name}`} title="Compare" className="h-4 w-4 cursor-pointer accent-primary" />
                                            </td>
                                            <td className="px-4 py-3">
                                                <Link to={`/fund/${fund.code}`} onClick={(e) => e.stopPropagation()} className="flex items-center gap-3 text-text font-medium hover:text-primary">
                                                    <Avatar name={fund.name} className="h-9 w-9 text-xs" />
                                                    <span>{fund.name}<span className="block text-xs font-normal text-muted">{fund.category} • {fund.subCategory}</span></span>
                                                </Link>
                                            </td>
                                            <td className="px-4 py-3 text-right"><Return value={fund.return1y} /></td>
                                            <td className="px-4 py-3 text-right"><Return value={fund.return3y} /></td>
                                            <td className="px-4 py-3 text-right"><Return value={fund.return5y} /></td>
                                            <td className="px-4 py-3 text-right text-text tabular-nums whitespace-nowrap">{formatCrore(fund.aum)}</td>
                                            <td className="px-4 py-3 text-center"><Stars rating={fund.rating} /></td>
                                            <td className="px-4 py-3"><RiskMeter risk={fund.risk} /></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                        <Pagination page={page} pageSize={PAGE_SIZE} total={funds.length} onChange={changePage} />
                    </>
                )}
            </div>
            <p className="text-xs text-muted">3 and 5 year returns are per year. Ratings and risk levels are from Groww. Past returns don't guarantee future results.</p>
            {compared.length > 0 && <CompareTray funds={compared} onRemove={toggleCompared} onClear={() => setCompared([])} />}
        </div>
    );
};

export default Market;
