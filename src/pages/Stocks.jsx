import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Heatmap from '../components/charts/Heatmap';
import Pagination from '../components/Pagination';
import SortHeader from '../components/SortHeader';
import { Avatar, Chip, LoadError, PageTitle, Return, SearchInput, Section, Select, Skeleton } from '../components/ui';
import { useApi } from '../hooks/useApi';
import { useTitle } from '../hooks/useTitle';
import { formatMarketCap, formatNumber, formatPrice, formatUpdated } from '../utils/format';
import { matchesWords, sortBy } from '../utils/sort';

const PAGE_SIZE = 50;

// SEBI counts the 100 largest companies as large caps and the next 150 as mid caps
const SIZES = { large: ['Large cap', 0, 100], mid: ['Mid cap', 100, 250], small: ['Small cap', 250, Infinity] };

const near = (value, target) => value && target && Math.abs(value / target - 1) <= 0.03;

const SCREENS = {
    gainers: { label: 'Top gainers', test: s => s.changePercent > 0, sort: 'changePercent' },
    losers: { label: 'Top losers', test: s => s.changePercent < 0, sort: 'changePercent', ascending: true },
    high: { label: 'Near 52-week high', test: s => near(s.price, s.high52), sort: 'marketCap' },
    low: { label: 'Near 52-week low', test: s => near(s.price, s.low52), sort: 'marketCap' },
    quality: { label: 'High ROE, low debt', test: s => s.roe >= 20 && s.debtToEquity !== null && s.debtToEquity < 0.3, sort: 'roe' },
    value: { label: 'P/E under 15', test: s => s.pe > 0 && s.pe < 15 && s.roe >= 10, sort: 'pe', ascending: true },
    dividend: { label: 'Dividend over 3%', test: s => s.dividendYield >= 3, sort: 'dividendYield' },
    volume: { label: 'Unusual volume', test: s => s.volume > 3 * s.averageVolume, sort: 'marketCap' }
};

const COLUMNS = [
    { field: 'price', label: 'Price', show: s => formatPrice(s.price) },
    { field: 'changePercent', label: 'Today', show: s => <Return value={s.changePercent} /> },
    { field: 'return1y', label: '1Y', show: s => <Return value={s.return1y} digits={1} /> },
    { field: 'marketCap', label: 'Market cap', show: s => formatMarketCap(s.marketCap) },
    { field: 'pe', label: 'P/E', show: s => formatNumber(s.pe, 1) },
    { field: 'roe', label: 'ROE', show: s => (s.roe === null ? '—' : `${formatNumber(s.roe, 1)}%`) },
    { field: 'dividendYield', label: 'Dividend', show: s => (s.dividendYield ? `${formatNumber(s.dividendYield, 1)}%` : '—') }
];

const Stocks = () => {
    const [params, setParams] = useSearchParams();
    const navigate = useNavigate();
    const { data, error, loading, reload } = useApi('/market/stocks', { refreshMs: 5 * 60 * 1000 });
    const [draft, setDraft] = useState(null);
    useTitle('Stocks', 'Indian shares with live prices, a market map, ready-made screens and key ratios.');

    const get = (name) => params.get(name) || '';
    const [query, sector, size, screen] = ['q', 'sector', 'size', 'screen'].map(get);
    const preset = SCREENS[screen];
    const sort = COLUMNS.some(c => c.field === get('sort'))
        ? { key: get('sort'), ascending: get('order') === 'asc' }
        : { key: preset?.sort || 'marketCap', ascending: Boolean(preset?.ascending) };

    const update = (changes, options) => setParams(current => {
        const next = new URLSearchParams(current);
        next.delete('page');
        for (const [name, value] of Object.entries(changes)) {
            if (value) next.set(name, value);
            else next.delete(name);
        }
        return next;
    }, options);

    const sectors = useMemo(() => [...new Set((data?.stocks || []).map(s => s.sector).filter(Boolean))].sort(), [data]);
    const stocks = useMemo(() => {
        const [, from, to] = SIZES[size] || [null, 0, Infinity];
        const matches = (data?.stocks || []).slice(from, to).filter(stock =>
            (!query.trim() || matchesWords(`${stock.name} ${stock.symbol}`, query.trim()))
            && (!sector || stock.sector === sector)
            && (!SCREENS[screen] || SCREENS[screen].test(stock)));
        return sortBy(matches, sort.key, sort.ascending);
    }, [data, query, sector, size, screen, sort.key, sort.ascending]);

    const map = useMemo(() => (data?.stocks || []).filter(s => !sector || s.sector === sector).slice(0, sector ? 60 : 120), [data, sector]);

    const lastPage = Math.max(1, Math.ceil(stocks.length / PAGE_SIZE));
    const page = Math.min(lastPage, Math.max(1, Math.floor(Number(get('page'))) || 1));
    const visible = stocks.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    const filtered = [query, sector, size, screen].some(Boolean);

    return (
        <div className="space-y-5">
            <PageTitle title="Stocks">{data ? `${formatNumber(data.stocks.length, 0)} companies on NSE • Up to 15 min delayed • ${formatUpdated(data.updatedAt)}` : 'Loading stocks...'}</PageTitle>

            <Section title={sector ? `${sector} map` : 'Market map'} subtitle="Size is company value. Colour is today's change.">
                <div className="px-3 pb-4 lg:px-6">
                    {data ? <Heatmap stocks={map} height={420} /> : !error || loading ? <Skeleton className="h-[420px]" /> : null}
                </div>
            </Section>

            <div className="flex flex-wrap items-center gap-2">
                <SearchInput label="Search stocks" placeholder="Search by name or symbol" className="min-w-[230px] flex-1" value={draft ?? query}
                    onChange={(e) => { setDraft(e.target.value); update({ q: e.target.value }, { replace: true }); }} onBlur={() => setDraft(null)} />
                <Select label="Sector" value={sector} onChange={(value) => update({ sector: value })}>{sectors.map(name => <option key={name}>{name}</option>)}</Select>
                <Select label="Company size" value={size} onChange={(value) => update({ size: value })}>{Object.entries(SIZES).map(([value, [label]]) => <option key={value} value={value}>{label}</option>)}</Select>
            </div>
            <div className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 lg:mx-0 lg:flex-wrap lg:px-0" role="group" aria-label="Screens">
                {Object.entries(SCREENS).map(([value, { label }]) => <Chip key={value} active={screen === value} onClick={() => update({ screen: screen === value ? '' : value, sort: '', order: '' })}>{label}</Chip>)}
                {filtered && <button onClick={() => setParams({})} className="link whitespace-nowrap px-2 text-sm">Clear all</button>}
            </div>

            <div className="card overflow-hidden">
                {!data && error && !loading && <LoadError error={error} onRetry={reload} />}
                {!data && (loading || !error) && <div className="space-y-3 p-3">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-11" />)}</div>}
                {data && (
                    <>
                        <p className="border-b border-border px-4 py-3 text-sm text-muted" role="status">{formatNumber(stocks.length, 0)} {stocks.length === 1 ? 'stock' : 'stocks'}{filtered ? ' found' : ''}</p>
                        {!stocks.length && <p className="p-10 text-center text-sm text-muted">No stocks match these filters.</p>}
                        <div className="divide-y divide-border lg:hidden">
                            {visible.map(stock => (
                                <Link key={stock.symbol} to={`/stock/${encodeURIComponent(stock.symbol)}`} className="flex items-center gap-3 p-3.5 active:bg-fill">
                                    <Avatar name={stock.name} />
                                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-text">{stock.name}</span><span className="text-xs text-muted">{formatMarketCap(stock.marketCap)}</span></span>
                                    <span className="text-right text-sm tabular-nums"><span className="block font-medium text-text">{formatPrice(stock.price)}</span><Return value={stock.changePercent} className="text-xs" /></span>
                                </Link>
                            ))}
                        </div>
                        {stocks.length > 0 && (
                            <table className="hidden w-full text-left text-sm lg:table">
                                <thead>
                                    <tr className="border-b border-border text-xs text-muted">
                                        <th className="px-4 py-3 font-medium">Company</th>
                                        {COLUMNS.map(({ field, label }) => <SortHeader key={field} field={field} label={label} sort={sort} onSort={() => update({ sort: field, order: sort.key === field && !sort.ascending ? 'asc' : '' })} />)}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border">
                                    {visible.map(stock => (
                                        <tr key={stock.symbol} onClick={() => navigate(`/stock/${encodeURIComponent(stock.symbol)}`)} className="cursor-pointer transition-colors hover:bg-fill">
                                            <td className="px-4 py-3">
                                                <Link to={`/stock/${encodeURIComponent(stock.symbol)}`} onClick={(e) => e.stopPropagation()} className="flex items-center gap-3 font-medium text-text hover:text-primary">
                                                    <Avatar name={stock.name} className="h-9 w-9 text-xs" />
                                                    <span className="min-w-0"><span className="block max-w-[260px] truncate">{stock.name}</span><span className="block text-xs font-normal text-muted">{stock.symbol} • {stock.sector}</span></span>
                                                </Link>
                                            </td>
                                            {COLUMNS.map(({ field, show }) => <td key={field} className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-text">{show(stock)}</td>)}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                        <Pagination page={page} pageSize={PAGE_SIZE} total={stocks.length} onChange={(next) => { update({ page: next > 1 ? String(next) : '' }); }} />
                    </>
                )}
            </div>
            <p className="text-xs text-muted">Prices and company figures are from TradingView. Its 1 year returns start from that day's opening price, so they can differ slightly from the chart.</p>
        </div>
    );
};

export default Stocks;
