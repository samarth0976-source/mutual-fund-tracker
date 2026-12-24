import { useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, Search } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useClickOutside } from '../../hooks/useClickOutside';
import { toResults, useSearch } from '../../hooks/useSearch';
import { PAGES } from '../../utils/pages';
import { matchesWords } from '../../utils/sort';
import { Avatar } from '../ui';

const HEADINGS = { mf: 'Mutual funds', stock: 'Stocks', etf: 'ETFs', page: 'Go to' };
const RECENT_KEY = 'recentSearches';

const readRecent = () => {
    try {
        return JSON.parse(localStorage.getItem(RECENT_KEY)) || [];
    } catch {
        return [];
    }
};

const toPath = (item) => (item.type === 'page' ? item.itemId : `/${item.type === 'mf' ? 'fund' : 'stock'}/${encodeURIComponent(item.itemId)}`);

/** Search over everything, from any page. Fully usable with the keyboard. */
const SearchPalette = ({ onClose }) => {
    const [query, setQuery] = useState('');
    const [selected, setSelected] = useState(0);
    const [recent] = useState(readRecent);
    const navigate = useNavigate();
    const ref = useClickOutside(onClose);
    const listRef = useRef(null);
    const text = query.trim();
    const { data, error, waiting } = useSearch(query);

    const items = useMemo(() => {
        const pages = PAGES
            .filter(page => !text || matchesWords(`${page.label} ${page.terms}`, text))
            .map(page => ({ type: 'page', itemId: page.path, name: page.label, icon: page.icon }));
        if (!text) return [...recent.map(item => ({ ...item, heading: 'Recent' })), ...pages];
        return [...(text.length > 1 ? toResults(data) : []), ...pages];
    }, [text, data, recent]);

    const current = Math.min(selected, items.length - 1);

    useEffect(() => {
        listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    }, [current]);

    const open = (item) => {
        if (item.type !== 'page') {
            const { type, itemId, name, detail } = item;
            const others = recent.filter(r => r.itemId !== itemId || r.type !== type);
            localStorage.setItem(RECENT_KEY, JSON.stringify([{ type, itemId, name, detail }, ...others].slice(0, 5)));
        }
        onClose();
        navigate(toPath(item));
    };

    const onKeyDown = (event) => {
        const move = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        if (move && items.length) {
            event.preventDefault();
            setSelected((current + move + items.length) % items.length);
        } else if (event.key === 'Enter' && items[current]) {
            event.preventDefault();
            open(items[current]);
        }
    };

    return (
        <div className="fade-in fixed inset-0 z-[60] bg-black/55 p-3 backdrop-blur-sm sm:p-6 sm:pt-[12vh]">
            <div ref={ref} role="dialog" aria-modal="true" aria-label="Search" className="pop-in mx-auto flex max-h-[80dvh] max-w-xl flex-col overflow-hidden rounded-3xl border border-border bg-surface shadow-float">
                <div className="flex items-center gap-3 border-b border-border px-5">
                    <Search className="h-5 w-5 flex-shrink-0 text-muted" />
                    <input autoFocus type="text" role="combobox" aria-expanded="true" aria-controls="search-results" aria-activedescendant={items.length ? `result-${current}` : undefined}
                        aria-label="Search funds, stocks and ETFs" placeholder="Search funds, stocks, ETFs or pages" autoComplete="off" value={query}
                        onChange={(e) => { setQuery(e.target.value); setSelected(0); }} onKeyDown={onKeyDown}
                        className="w-full bg-transparent py-4 text-base text-text placeholder:text-muted focus:outline-none" />
                    <button onClick={onClose} className="rounded-md border border-border px-1.5 py-0.5 text-xs text-muted hover:text-text" aria-label="Close search">Esc</button>
                </div>
                <ul ref={listRef} id="search-results" role="listbox" aria-label="Results" className="overflow-y-auto p-2">
                    {items.map((item, i) => {
                        const heading = item.heading || HEADINGS[item.type];
                        const previous = items[i - 1];
                        const Icon = item.icon;
                        return (
                            <li key={`${heading}:${item.type}:${item.itemId}`} role="presentation">
                                {heading !== (previous && (previous.heading || HEADINGS[previous.type])) && <p className="px-3 pb-1 pt-3 text-xs font-medium text-muted">{heading}</p>}
                                <button id={`result-${i}`} role="option" aria-selected={i === current} onClick={() => open(item)} onMouseMove={() => setSelected(i)}
                                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left ${i === current ? 'bg-fill' : ''}`}>
                                    {Icon ? <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-fill text-muted"><Icon className="h-4 w-4" /></span> : <Avatar name={item.name} className="h-9 w-9 text-xs" />}
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm font-medium text-text">{item.name}</span>
                                        {item.detail && <span className="block truncate text-xs text-muted">{item.detail}</span>}
                                    </span>
                                    {i === current && <CornerDownLeft className="h-4 w-4 flex-shrink-0 text-muted" />}
                                </button>
                            </li>
                        );
                    })}
                    {text.length > 1 && waiting && <li className="px-3 py-3 text-sm text-muted">Searching...</li>}
                    {text.length > 1 && !waiting && error && <li className="px-3 py-3 text-sm text-danger">{error.message}</li>}
                    {text.length > 1 && !waiting && !error && !items.length && <li className="px-3 py-8 text-center text-sm text-muted">Nothing found for "{text}".</li>}
                </ul>
            </div>
        </div>
    );
};

export default SearchPalette;
