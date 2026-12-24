import { useState } from 'react';
import { toResults, useSearch } from '../hooks/useSearch';
import { Avatar, SearchInput } from './ui';

/** Finds a fund, stock or ETF and passes it to `onPick`. */
const SecurityPicker = ({ types, onPick, placeholder = 'Search by name or symbol', autoFocus = false, label = 'Find an investment' }) => {
    const [query, setQuery] = useState('');
    const { data, error, waiting } = useSearch(query);
    const results = query.trim().length > 1 ? toResults(data, types) : [];

    const pick = (item) => {
        setQuery('');
        onPick(item);
    };

    return (
        <div>
            <SearchInput label={label} placeholder={placeholder} autoFocus={autoFocus} autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    if (results.length && !waiting) pick(results[0]);
                }} />
            {query.trim().length > 1 && (
                <ul className="mt-2 max-h-72 overflow-y-auto rounded-2xl border border-border">
                    {results.map(item => (
                        <li key={`${item.type}:${item.itemId}`}>
                            <button type="button" onClick={() => pick(item)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-fill">
                                <Avatar name={item.name} className="h-8 w-8 text-xs" />
                                <span className="min-w-0">
                                    <span className="block truncate text-sm font-medium text-text">{item.name}</span>
                                    <span className="block truncate text-xs text-muted">{item.detail}</span>
                                </span>
                            </button>
                        </li>
                    ))}
                    {!results.length && <li className="px-4 py-3 text-sm text-muted">{waiting ? 'Searching...' : error ? error.message : 'Nothing found.'}</li>}
                </ul>
            )}
        </div>
    );
};

export default SecurityPicker;
