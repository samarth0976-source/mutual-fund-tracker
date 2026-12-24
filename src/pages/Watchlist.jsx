import { useState } from 'react';
import { BarChart3, Bookmark, ChevronDown, Edit2, LineChart, Plus, Trash2, TrendingUp, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import NameDialog from '../components/NameDialog';
import { Alert, LoadError, Modal, Skeleton } from '../components/ui';
import { useApi } from '../hooks/useApi';
import { api } from '../services/api';

const TYPES = {
    mf: { label: 'Mutual fund', icon: TrendingUp, path: 'fund' },
    stock: { label: 'Stock', icon: BarChart3, path: 'stock' },
    etf: { label: 'ETF', icon: LineChart, path: 'stock' }
};

const iconButton = 'p-2 text-muted rounded-lg transition-colors';

const Item = ({ item, onRemove }) => {
    const { label, icon: Icon, path } = TYPES[item.type];
    return (
        <li className="flex items-center gap-2 px-4 py-3 hover:bg-fill">
            <Link to={`/${path}/${encodeURIComponent(item.itemId)}`} className="flex items-center gap-4 flex-1 min-w-0 group">
                <span className="p-2.5 rounded-xl bg-background text-primary"><Icon className="w-4 h-4" /></span>
                <span className="min-w-0">
                    <span className="block text-sm lg:text-base text-text font-medium truncate group-hover:text-primary">{item.name}</span>
                    <span className="text-xs text-muted">{label}</span>
                </span>
            </Link>
            <button onClick={onRemove} aria-label={`Remove ${item.name}`} className={`${iconButton} hover:text-danger hover:bg-danger/10`}><X className="w-4 h-4" /></button>
        </li>
    );
};

const Watchlist = () => {
    const { data, error: loadError, loading, reload } = useApi('/watchlist');
    const [closed, setClosed] = useState([]);
    const [dialog, setDialog] = useState(null); // { type: 'create' | 'rename' | 'delete', watchlist }
    const [error, setError] = useState(null);

    const watchlists = data?.watchlists || [];
    const closeDialog = () => setDialog(null);

    const save = async (path, options) => {
        await api(`/watchlist${path}`, options);
        setError(null);
        reload();
    };
    const saveOrShowError = async (path, options) => {
        try {
            await save(path, options);
        } catch (err) {
            setError(err.message);
        }
    };

    const toggle = (id) => setClosed(current => (current.includes(id) ? current.filter(x => x !== id) : [...current, id]));

    return (
        <div className="space-y-4 lg:space-y-6">
            <div className="flex items-center justify-between gap-4">
                <div>
                    <h1 className="text-xl lg:text-2xl font-bold text-text mb-1">My Watchlists</h1>
                    <p className="text-sm text-muted">Funds, stocks and ETFs you want to follow</p>
                </div>
                <button onClick={() => setDialog({ type: 'create' })} className="flex items-center gap-2 px-4 py-2.5 bg-primary text-white font-medium rounded-xl hover:opacity-90 text-sm flex-shrink-0">
                    <Plus className="w-4 h-4" /> New
                </button>
            </div>

            {error && <Alert>{error}</Alert>}
            {!data && loadError && !loading && <div className="bg-surface border border-border rounded-xl"><LoadError error={loadError} onRetry={reload} /></div>}
            {!data && (loading || !loadError) && <><Skeleton className="h-32" /><Skeleton className="h-32" /></>}

            {data && !watchlists.length && (
                <div className="bg-surface border border-border rounded-2xl p-10 text-center">
                    <Bookmark className="w-12 h-12 text-muted mx-auto mb-4" />
                    <p className="text-text font-semibold mb-1">No watchlists yet</p>
                    <p className="text-sm text-muted">Create one, then add funds and stocks from their pages.</p>
                </div>
            )}

            {watchlists.map(watchlist => {
                const open = !closed.includes(watchlist._id);
                return (
                    <section key={watchlist._id} className="bg-surface border border-border rounded-2xl overflow-hidden">
                        <div className="flex items-center gap-1 p-3 lg:p-4">
                            <button onClick={() => toggle(watchlist._id)} aria-expanded={open} className="flex items-center gap-3 flex-1 min-w-0 text-left">
                                <ChevronDown className={`w-5 h-5 text-muted flex-shrink-0 transition-transform ${open ? '' : '-rotate-90'}`} />
                                <span className="font-semibold text-text truncate">{watchlist.name}</span>
                                <span className="text-xs text-muted flex-shrink-0">{watchlist.items.length} {watchlist.items.length === 1 ? 'item' : 'items'}</span>
                            </button>
                            <button onClick={() => setDialog({ type: 'rename', watchlist })} aria-label={`Rename ${watchlist.name}`} className={`${iconButton} hover:text-text hover:bg-fill`}><Edit2 className="w-4 h-4" /></button>
                            <button onClick={() => setDialog({ type: 'delete', watchlist })} aria-label={`Delete ${watchlist.name}`} className={`${iconButton} hover:text-danger hover:bg-danger/10`}><Trash2 className="w-4 h-4" /></button>
                        </div>
                        {open && (
                            <ul className="divide-y divide-border border-t border-border">
                                {!watchlist.items.length && <li className="p-6 text-center text-sm text-muted">Nothing here yet. Add funds and stocks from their pages.</li>}
                                {watchlist.items.map(item => (
                                    <Item key={item._id} item={item} onRemove={() => saveOrShowError(`/${watchlist._id}/items/${item._id}`, { method: 'DELETE' })} />
                                ))}
                            </ul>
                        )}
                    </section>
                );
            })}

            {dialog?.type === 'create' && (
                <NameDialog title="New watchlist" action="Create" onClose={closeDialog} onSave={(name) => save('', { method: 'POST', body: { name } })} />
            )}
            {dialog?.type === 'rename' && (
                <NameDialog title="Rename watchlist" action="Save" initial={dialog.watchlist.name} onClose={closeDialog}
                    onSave={(name) => save(`/${dialog.watchlist._id}`, { method: 'PUT', body: { name } })} />
            )}
            {dialog?.type === 'delete' && (
                <Modal title="Delete watchlist?" onClose={closeDialog}>
                    <p className="text-sm text-muted mb-5">"{dialog.watchlist.name}" and its {dialog.watchlist.items.length} items will be deleted.</p>
                    <div className="flex gap-3">
                        <button onClick={closeDialog} className="flex-1 px-4 py-2.5 rounded-xl border border-border text-muted hover:text-text">Cancel</button>
                        <button onClick={() => { closeDialog(); saveOrShowError(`/${dialog.watchlist._id}`, { method: 'DELETE' }); }}
                            className="flex-1 px-4 py-2.5 rounded-xl bg-danger text-white font-medium">Delete</button>
                    </div>
                </Modal>
            )}
        </div>
    );
};

export default Watchlist;
