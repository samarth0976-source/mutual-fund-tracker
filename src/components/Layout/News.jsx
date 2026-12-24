import { useState } from 'react';
import { Bell } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApi } from '../../hooks/useApi';
import { useClickOutside } from '../../hooks/useClickOutside';
import { formatUpdated } from '../../utils/format';

const SEEN_KEY = 'lastNewsSeen';

const Story = ({ story, onOpen }) => {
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
            <button onClick={toggle} aria-label="Market news" aria-expanded={open} className="relative text-muted hover:text-text transition-colors p-2">
                <Bell className="w-5 h-5" />
                {latest && latest !== seen && <span className="absolute top-1 right-1 w-2 h-2 bg-danger rounded-full" />}
            </button>

            {open && (
                <div className="fixed left-4 right-4 top-16 sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96 bg-surface border border-border rounded-xl shadow-2xl max-h-96 overflow-y-auto z-50">
                    <h2 className="px-4 py-3 border-b border-border font-semibold text-text">Market news</h2>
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
