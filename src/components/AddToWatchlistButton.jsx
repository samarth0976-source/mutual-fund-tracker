import { useState } from 'react';
import { Bookmark, Check, ChevronDown, Plus } from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { useClickOutside } from '../hooks/useClickOutside';
import { api } from '../services/api';
import NameDialog from './NameDialog';

const AddToWatchlistButton = ({ type, itemId, name }) => {
    const { data, error: loadError, loading, reload } = useApi('/watchlist');
    const [open, setOpen] = useState(false);
    const [creating, setCreating] = useState(false);
    const [busyId, setBusyId] = useState(null);
    const [error, setError] = useState(null);
    const ref = useClickOutside(() => setOpen(false));

    const watchlists = data?.watchlists || [];
    const findEntry = (watchlist) => watchlist.items.find(item => item.type === type && item.itemId === itemId);
    const saved = watchlists.some(findEntry);
    const message = error || (!data && loadError?.message);

    const toggle = async (watchlist) => {
        const entry = findEntry(watchlist);
        setBusyId(watchlist._id);
        setError(null);
        try {
            if (entry) await api(`/watchlist/${watchlist._id}/items/${entry._id}`, { method: 'DELETE' });
            else await api(`/watchlist/${watchlist._id}/items`, { method: 'POST', body: { type, itemId, name } });
        } catch (err) {
            setError(err.message);
        }
        reload();
        setBusyId(null);
    };

    const create = async (listName) => {
        const { watchlist } = await api('/watchlist', { method: 'POST', body: { name: listName } });
        await toggle(watchlist);
        setOpen(true);
    };

    return (
        <div className="relative" ref={ref}>
            <button onClick={() => setOpen(!open)} aria-expanded={open}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-surface border border-border hover:border-primary/50 transition-colors text-sm font-medium text-text">
                <Bookmark className={`w-4 h-4 ${saved ? 'fill-primary text-primary' : 'text-muted'}`} />
                {saved ? 'Saved' : 'Watchlist'}
                <ChevronDown className={`w-4 h-4 text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>

            {open && (
                <div className="absolute top-full left-0 mt-2 w-64 bg-surface border border-border rounded-xl shadow-2xl z-20 overflow-hidden">
                    <div className="max-h-60 overflow-y-auto">
                        {message && <p className="px-4 py-3 text-sm text-danger" role="alert">{message}</p>}
                        {!data && loading && <p className="px-4 py-3 text-sm text-muted">Loading...</p>}
                        {data && !watchlists.length && <p className="px-4 py-3 text-sm text-muted">You have no watchlists yet.</p>}
                        {watchlists.map(watchlist => (
                            <button key={watchlist._id} onClick={() => toggle(watchlist)} disabled={busyId !== null} role="menuitemcheckbox" aria-checked={Boolean(findEntry(watchlist))}
                                className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left text-sm text-text hover:bg-fill disabled:opacity-60">
                                <span className="truncate">{watchlist.name}</span>
                                {findEntry(watchlist) && <Check className="w-4 h-4 text-primary flex-shrink-0" />}
                            </button>
                        ))}
                    </div>
                    <button onClick={() => setCreating(true)} className="w-full flex items-center gap-2 px-4 py-3 text-sm font-medium text-primary border-t border-border hover:bg-fill">
                        <Plus className="w-4 h-4" /> New watchlist
                    </button>
                </div>
            )}

            {creating && <NameDialog title="New watchlist" action="Create and add" onSave={create} onClose={() => setCreating(false)} />}
        </div>
    );
};

export default AddToWatchlistButton;
