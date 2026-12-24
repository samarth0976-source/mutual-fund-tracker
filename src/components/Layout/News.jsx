import { useState } from 'react';
import { Bell } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApi } from '../../hooks/useApi';
import { useClickOutside } from '../../hooks/useClickOutside';
import { formatUpdated } from '../../utils/format';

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

const News = () => {
    const [open, setOpen] = useState(false);
    const [seen, setSeen] = useState(() => localStorage.getItem(SEEN_KEY));
    const { data } = useApi('/news', { refreshMs: 15 * 60 * 1000 });
    const ref = useClickOutside(() => setOpen(false));

    const news = data?.news || [];
    const latest = news[0]?.id;

    const toggle = () => {
        setOpen(!open);
        if (latest) {
            localStorage.setItem(SEEN_KEY, latest);
            setSeen(latest);
        }
    };

    return (
        <div className="relative" ref={ref}>
            <button onClick={toggle} aria-label="Market news" aria-expanded={open} className="icon-button relative">
                <Bell className="h-5 w-5" />
                {latest && latest !== seen && <span className="absolute right-2 top-2 h-2 w-2 bg-danger rounded-full" />}
            </button>

            {open && (
                <div className="pop-in fixed inset-x-3 top-[4.25rem] z-50 max-h-[70vh] overflow-y-auto rounded-2xl border border-border bg-surface shadow-float sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-3 sm:w-96">
                    <h2 className="border-b border-border px-4 py-3 font-display font-semibold text-text">Market news</h2>
                    {news.map(item => (
                        <Story key={item.id} story={item} onOpen={() => setOpen(false)} />
                    ))}
                    {news.length > 0 && <p className="px-4 py-2 text-xs text-muted">News from Groww</p>}
                    {!news.length && <p className="p-4 text-center text-muted text-sm">News isn't available right now.</p>}
                </div>
            )}
        </div>
    );
};

export default News;
