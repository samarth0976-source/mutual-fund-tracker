import { useState } from 'react';
import { Target, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { RangeBar } from '../../components/charts/Bars';
import PlanTester from '../../components/PlanTester';
import SecurityPicker from '../../components/SecurityPicker';
import SignInLink from '../../components/SignInLink';
import { Alert, Badge, EmptyState, LoadError, Return, Section, Skeleton } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useApi } from '../../hooks/useApi';
import { api } from '../../services/api';
import { formatDate, formatPrice } from '../../utils/format';
import { toast } from '../../utils/toast';

const STATUS = { target: ['success', 'Target reached'], stop: ['danger', 'Stop-loss reached'], open: ['plain', 'Waiting'], unknown: ['plain', 'No prices right now'] };

const Plan = ({ plan, onRemove }) => {
    const [tone, label] = STATUS[plan.status];
    return (
        <li className="card p-5">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0"><Link to={`/stock/${encodeURIComponent(plan.symbol)}`} className="block truncate font-semibold text-text hover:text-primary">{plan.name}</Link>
                    <p className="text-xs text-muted">From {formatPrice(plan.price)} on {formatDate(plan.date)}</p></div>
                <button onClick={onRemove} aria-label={`Remove ${plan.name}`} className="icon-button -mr-2 -mt-1 hover:!text-danger"><Trash2 className="h-4 w-4" /></button>
            </div>
            <p className="mt-3 flex flex-wrap items-center gap-2 text-sm"><Badge tone={tone}>{label}{plan.reachedOn ? ` on ${formatDate(plan.reachedOn)}` : ''}</Badge>{plan.current !== null && <span className="tabular-nums text-muted">Now {formatPrice(plan.current)} <Return value={(plan.current / plan.price - 1) * 100} /></span>}</p>
            {plan.current !== null && <div className="mt-5"><RangeBar low={plan.stop} high={plan.target} value={plan.current} format={formatPrice} labels={['Stop-loss', 'Target']} /></div>}
        </li>
    );
};

const Plans = () => {
    const { user } = useAuth();
    const { data, error, loading, reload } = useApi(user ? '/plans' : null, { refreshMs: 5 * 60 * 1000 });
    const [picked, setPicked] = useState(null);
    const [failure, setFailure] = useState(null);

    const remove = async (plan) => {
        try {
            await api(`/plans/${plan.id}`, { method: 'DELETE' });
            toast('Plan removed');
            setFailure(null);
        } catch (err) {
            setFailure(err.message);
        }
        reload();
    };

    return (
        <div className="space-y-6">
            <Section title={picked ? picked.name : 'Try a target and stop-loss'} subtitle={picked ? 'On its own past daily prices' : 'See how often they would have been reached in the past'} action={picked && <button onClick={() => setPicked(null)} className="link text-sm">Choose another</button>}>
                <div className="px-4 pb-6 pt-1 lg:px-6">{picked ? <PlanTester key={picked.itemId} symbol={picked.itemId} onSaved={reload} /> : <div className="max-w-lg"><SecurityPicker types={['stock', 'etf']} label="Find a share or ETF" placeholder="Share or ETF" onPick={setPicked} /></div>}</div>
            </Section>
            {user && <p className="text-sm text-muted">We tell you when a price is reached. <Link to="/settings" className="link">Get it as a notification</Link>.</p>}
            {failure && <Alert>{failure}</Alert>}
            {!user ? <section className="card"><EmptyState icon={Target} title="Keep an eye on your prices" action={<SignInLink className="button-main">Sign in</SignInLink>}>Try any target and stop-loss above. Sign in to save them and see when they are reached.</EmptyState></section>
                : !data ? (error && !loading ? <section className="card"><LoadError error={error} onRetry={reload} /></section> : <Skeleton className="h-40" />)
                : data.plans.length ? <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{data.plans.map(plan => <Plan key={plan.id} plan={plan} onRemove={() => remove(plan)} />)}</ul>
                    : <section className="card"><EmptyState icon={Target} title="No plans yet">Choose a share above, set your own target and stop-loss, and watch them here.</EmptyState></section>}
        </div>
    );
};

export default Plans;
