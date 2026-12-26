import { useState } from 'react';
import { Bell, Rocket, Target, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useApi } from '../../hooks/useApi';
import { useClickOutside } from '../../hooks/useClickOutside';
import { api } from '../../services/api';
import { formatUpdated } from '../../utils/format';
import { Tabs } from '../ui';

const SEEN_KEY = 'lastNewsSeen';

export const Story = ({ story, onOpen }) => {
    const content = (
        <>
            <span className="block text-sm font-medium text-text mb-1">{story.title}</span>
            {story.summary && <span className="block text-xs text-muted mb-1 whitespace-pre-line">{story.summary}</span>}
            <span className="block text-xs text-muted">
                {[story.company, story.publishedAt && formatUpdated(story.publishedAt)].filter(Boolean).join(' • ')}
            </span>
        </>
    );
    const className = 'block px-4 py-3 border-b border-border last:border-0';
    return story.symbol
        ? <Link to={`/stock/${encodeURIComponent(story.symbol)}`} onClick={onOpen} className={`${className} hover:bg-fill`}>{content}</Link>
        : <div className={className}>{content}</div>;
};

const ICONS = { prices: Target, ratings: TriangleAlert, ipos: Rocket };

const AlertItem = ({ alert, onOpen }) => {
    const Icon = ICONS[alert.kind];
    return (
        <Link to={alert.path} onClick={onOpen} className="flex gap-3 border-b border-border px-4 py-3 last:border-0 hover:bg-fill">
            <Icon className={`mt-0.5 h-4 w-4 flex-shrink-0 ${alert.isNew ? 'text-primary' : 'text-muted'}`} />
            <span className="min-w-0"><span className={`block text-sm text-text ${alert.isNew ? 'font-semibold' : 'font-medium'}`}>{alert.title}</span>
                <span className="my-0.5 block text-xs leading-relaxed text-muted">{alert.text}</span><span className="block text-xs text-muted">{formatUpdated(alert.createdAt)}</span></span>
        </Link>
    );
};

const TABS = [{ value: 'alerts', label: 'Alerts' }, { value: 'news', label: 'News' }];

/** The bell: someone's own alerts, and market news */
const News = () => {
    const { user } = useAuth();
    const [open, setOpen] = useState(false);
    const [seen, setSeen] = useState(() => localStorage.getItem(SEEN_KEY));
    const [chosen, setChosen] = useState(null);
    const { data } = useApi('/news', { refreshMs: 15 * 60 * 1000 });
    const own = useApi(user ? '/alerts' : null, { refreshMs: 5 * 60 * 1000 });
    const ref = useClickOutside(() => setOpen(false));

    const news = data?.news || [];
    const latest = news[0]?.id;
    const alerts = own.data?.alerts || [];
    const unread = own.data?.unread || 0;
    const tab = user ? chosen || (alerts.length ? 'alerts' : 'news') : 'news';

    const toggle = () => {
        setOpen(!open);
        setChosen(null);
        // They stay marked as new until the list is loaded again
        if (!open && unread) api('/alerts/read', { method: 'POST' }).catch(() => {});
        if (open && unread) own.reload();
        if (latest) {
            localStorage.setItem(SEEN_KEY, latest);
            setSeen(latest);
        }
    };
    const close = () => {
        setOpen(false);
        if (unread) own.reload();
    };

    return (
        <div className="relative" ref={ref}>
            <button onClick={toggle} aria-label={unread ? `Alerts and news, ${unread} new` : 'Alerts and news'} aria-expanded={open} className="icon-button relative">
                <Bell className="h-5 w-5" />
                {unread > 0 ? <span className="absolute right-0.5 top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-danger px-1 text-[11px] font-bold text-white dark:text-[#0b1211]">{unread > 9 ? '9+' : unread}</span>
                    : latest && latest !== seen && <span className="absolute right-2 top-2 h-2 w-2 bg-danger rounded-full" />}
            </button>

            {open && (
                <div className="pop-in fixed inset-x-3 top-[4.25rem] z-50 max-h-[70vh] overflow-y-auto rounded-2xl border border-border bg-surface shadow-float sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-3 sm:w-96">
                    <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-border bg-surface px-4 py-2.5">
                        {user ? <Tabs small label="Show" options={TABS} value={tab} onChange={setChosen} /> : <h2 className="py-1 font-display font-semibold text-text">Market news</h2>}
                        {user && <Link to="/settings" onClick={close} className="link text-xs">Alert settings</Link>}
                    </div>
                    {tab === 'alerts' && (
                        <>
                            {alerts.map(alert => <AlertItem key={alert.id} alert={alert} onOpen={close} />)}
                            {!alerts.length && <p className="px-6 py-8 text-center text-sm text-muted">{own.error && !own.data ? "Alerts can't be loaded right now." : 'Nothing yet. You hear here when a target is reached, something you own is rated Avoid, or an IPO becomes Apply.'}</p>}
                        </>
                    )}
                    {tab === 'news' && (
                        <>
                            {news.map(item => <Story key={item.id} story={item} onOpen={close} />)}
                            {news.length > 0 && <p className="px-4 py-2 text-xs text-muted">News from Groww</p>}
                            {!news.length && <p className="p-4 text-center text-muted text-sm">News isn&apos;t available right now.</p>}
                        </>
                    )}
                </div>
            )}
        </div>
    );
};

export default News;
