import { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useApi } from '../../hooks/useApi';
import { useClickOutside } from '../../hooks/useClickOutside';

/** Quick fund search from any page (Pro) */
const FundSearch = ({ onDone }) => {
    const { user } = useAuth();
    const [query, setQuery] = useState('');
    const [submitted, setSubmitted] = useState('');
    const ref = useClickOutside(() => setQuery(''));

    // Wait for a pause in typing
    useEffect(() => {
        const timer = setTimeout(() => setSubmitted(query.trim()), 300);
        return () => clearTimeout(timer);
    }, [query]);

    const canSearch = user.isPro && query.trim().length >= 3;
    const { data, error, loading } = useApi(
        canSearch && submitted.length >= 3 ? `/funds/search?q=${encodeURIComponent(submitted)}` : null
    );
    const waiting = loading || submitted !== query.trim();

    const close = () => {
        setQuery('');
        onDone();
    };

    const panel = 'absolute top-full left-0 right-0 mt-2 bg-surface border border-border rounded-xl shadow-2xl z-50';

    return (
        <div ref={ref} className="relative flex-1 max-w-xl">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted w-5 h-5" />
            <input
                type="text"
                aria-label="Quick fund search"
                placeholder={user.isPro ? 'Search mutual funds...' : 'Quick search (Pro)...'}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full bg-surface border border-border rounded-xl py-2.5 pl-10 pr-10 text-text placeholder:text-muted focus:outline-none focus:border-primary text-sm"
            />
            {query && (
                <button onClick={() => setQuery('')} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-text">
                    <X className="w-4 h-4" />
                </button>
            )}

            {query && !user.isPro && (
                <div className={`${panel} p-4 text-center`}>
                    <p className="text-text font-medium mb-1">Quick search is a Pro feature</p>
                    <p className="text-sm text-muted mb-3">
                        You can search for free on the <Link to="/market" onClick={close} className="text-primary hover:underline">Mutual Funds</Link> page.
                    </p>
                    <Link to="/payment" onClick={close} className="inline-block bg-primary text-white text-sm px-4 py-2 rounded-lg hover:opacity-90">
                        Upgrade to Pro
                    </Link>
                </div>
            )}

            {canSearch && (
                <div className={`${panel} max-h-96 overflow-y-auto`}>
                    {!waiting && data?.funds.map(fund => (
                        <Link key={fund.code} to={`/fund/${fund.code}`} onClick={close}
                            className="block px-4 py-3 hover:bg-fill border-b border-border last:border-0">
                            <span className="block text-sm font-medium text-text">{fund.name}</span>
                            <span className="text-xs text-muted">{fund.subCategory}</span>
                        </Link>
                    ))}
                    {(waiting || error || !data?.funds.length) && (
                        <p className="p-4 text-center text-muted text-sm">
                            {waiting ? 'Searching...' : error ? error.message : 'No funds found'}
                        </p>
                    )}
                </div>
            )}
        </div>
    );
};

export default FundSearch;
