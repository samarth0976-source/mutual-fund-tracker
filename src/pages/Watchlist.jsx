import { useMemo, useState } from 'react';
import { Bookmark, Edit2, Plus, Trash2, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import NameDialog from '../components/NameDialog';
import SecurityPicker from '../components/SecurityPicker';
import { Alert, Avatar, EmptyState, LoadError, Modal, PageTitle, Return, Skeleton } from '../components/ui';
import { useApi } from '../hooks/useApi';
import { useTitle } from '../hooks/useTitle';
import { api } from '../services/api';
import { formatPrice } from '../utils/format';
import { toast } from '../utils/toast';

const TYPES = { mf: { label: 'Mutual fund', path: 'fund' }, stock: { label: 'Stock', path: 'stock' }, etf: { label: 'ETF', path: 'stock' } };

const Item = ({ item, quote, onRemove }) => {
    const { label, path } = TYPES[item.type];
    return (
        <li className="group flex items-center gap-1 pr-2 transition-colors hover:bg-fill lg:pr-4">
            <Link to={`/${path}/${encodeURIComponent(item.itemId)}`} className="flex min-w-0 flex-1 items-center gap-4 py-3 pl-4 lg:pl-6">
                <Avatar name={item.name} />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-text group-hover:text-primary">{item.name}</span><span className="text-xs text-muted">{label}</span></span>
                <span className="hidden w-24 text-right text-sm sm:block"><span className="block text-xs text-muted">1 year</span><Return value={quote?.return1y} digits={1} /></span>
                <span className="w-24 text-right text-sm"><span className="block font-medium tabular-nums text-text">{formatPrice(quote?.price)}</span><Return value={quote?.changePercent} className="text-xs" /></span>
            </Link>
            <button onClick={onRemove} aria-label={`Remove ${item.name}`} className="icon-button hover:!text-danger"><X className="h-4 w-4" /></button>
        </li>
    );
};

const Watchlist = () => {
    const { data, error: loadError, loading, reload } = useApi('/watchlist');
    useTitle('Watchlist');
    const [dialog, setDialog] = useState(null); // { type: 'create' | 'rename' | 'delete', watchlist }
    const [error, setError] = useState(null);

    const watchlists = data?.watchlists || [];
    const items = useMemo(() => [...new Set((data?.watchlists || []).flatMap(list => list.items.map(item => `${item.type}:${item.itemId}`)))].sort(), [data]);
    const quotes = useApi(items.length ? `/market/quotes?items=${items.map(encodeURIComponent).join(',')}` : null, { refreshMs: 60 * 1000 }).data?.quotes;
    const closeDialog = () => setDialog(null);

    const save = async (path, options) => {
        await api(`/watchlist${path}`, options);
        setError(null);
        reload();
    };
    const saveOrShowError = async (path, options, message) => {
        try {
            await save(path, options);
            if (message) toast(message);
        } catch (err) {
            setError(err.message);
        }
    };

    return (
        <div className="space-y-5 lg:space-y-6">
            <PageTitle title="Watchlist" action={<button onClick={() => setDialog({ type: 'create' })} className="button-main"><Plus className="h-4 w-4" /> New list</button>}>Funds, stocks and ETFs you want to follow</PageTitle>

            {error && <Alert>{error}</Alert>}
            {!data && loadError && !loading && <div className="card"><LoadError error={loadError} onRetry={reload} /></div>}
            {!data && (loading || !loadError) && <><Skeleton className="h-40" /><Skeleton className="h-40" /></>}
            {data && !watchlists.length && (
                <div className="card"><EmptyState icon={Bookmark} title="No watchlists yet" action={<button onClick={() => setDialog({ type: 'create' })} className="button-main">Create a list</button>}>
                    Make one for an idea, such as "Next month" or "Gold", and follow the prices together.
                </EmptyState></div>
            )}

            <div className="grid items-start gap-5 xl:grid-cols-2 xl:gap-6">
                {watchlists.map(watchlist => (
                    <section key={watchlist._id} className="card overflow-hidden" aria-label={watchlist.name}>
                        <div className="flex items-center gap-1 border-b border-border py-3 pl-4 pr-2 lg:pl-6 lg:pr-4">
                            <h2 className="min-w-0 flex-1 truncate font-display text-lg font-semibold">{watchlist.name} <span className="font-sans text-xs font-normal text-muted">{watchlist.items.length} {watchlist.items.length === 1 ? 'item' : 'items'}</span></h2>
                            <button onClick={() => setDialog({ type: 'add', watchlist })} aria-label={`Add to ${watchlist.name}`} className="icon-button"><Plus className="h-4 w-4" /></button>
                            <button onClick={() => setDialog({ type: 'rename', watchlist })} aria-label={`Rename ${watchlist.name}`} className="icon-button"><Edit2 className="h-4 w-4" /></button>
                            <button onClick={() => setDialog({ type: 'delete', watchlist })} aria-label={`Delete ${watchlist.name}`} className="icon-button hover:!text-danger"><Trash2 className="h-4 w-4" /></button>
                        </div>
                        <ul className="divide-y divide-border">
                            {!watchlist.items.length && <li className="p-8 text-center text-sm text-muted">Nothing here yet. Use + to add something.</li>}
                            {watchlist.items.map(item => (
                                <Item key={item._id} item={item} quote={quotes?.[`${item.type}:${item.itemId}`]} onRemove={() => saveOrShowError(`/${watchlist._id}/items/${item._id}`, { method: 'DELETE' })} />
                            ))}
                        </ul>
                    </section>
                ))}
            </div>

            {dialog?.type === 'add' && (
                <Modal title={`Add to ${dialog.watchlist.name}`} onClose={closeDialog}>
                    <SecurityPicker autoFocus onPick={async ({ type, itemId, name }) => {
                        closeDialog();
                        await saveOrShowError(`/${dialog.watchlist._id}/items`, { method: 'POST', body: { type, itemId, name } }, `${name} added`);
                    }} />
                </Modal>
            )}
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
                        <button onClick={closeDialog} className="button-quiet flex-1">Cancel</button>
                        <button onClick={() => { closeDialog(); saveOrShowError(`/${dialog.watchlist._id}`, { method: 'DELETE' }); }}
                            className="button-danger flex-1">Delete</button>
                    </div>
                </Modal>
            )}
        </div>
    );
};

export default Watchlist;
