import { Suspense, useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { watchForSleep } from '../../services/api';
import { LEGAL } from '../../utils/pages';
import { Spinner } from '../ui';
import BottomNav from './BottomNav';
import SearchPalette from './SearchPalette';
import Ticker from './Ticker';
import TopBar from './TopBar';

const Page = () => {
    const { pathname } = useLocation();
    return <Suspense fallback={<Spinner />}><div key={pathname} className="page-enter"><Outlet /></div></Suspense>;
};

const Footer = () => (
    <footer className="mx-auto mt-12 flex max-w-[1360px] flex-wrap justify-between gap-x-8 gap-y-3 border-t border-border px-4 py-6 text-xs text-muted lg:px-8">
        <p className="max-w-2xl">Suggestions are worked out by a computer from past data, and can be wrong. FundX is not registered with SEBI. Past returns don't guarantee future results. Prices can be delayed.</p>
        <nav aria-label="Legal" className="flex gap-5">
            {LEGAL.map(([label, path]) => <Link key={path} to={path} className="hover:text-text">{label}</Link>)}
        </nav>
    </footer>
);

/** Shown while the free server starts up after a quiet time */
const WakingNotice = () => {
    const [isAsleep, setIsAsleep] = useState(false);
    useEffect(() => watchForSleep(setIsAsleep), []);
    if (!isAsleep) return null;
    return (
        <p role="status" className="mb-5 flex items-center gap-3 rounded-2xl bg-primary/10 px-5 py-4 text-sm text-text">
            <Clock className="h-4 w-4 flex-shrink-0 text-primary" /> The server is waking up. This can take up to a minute, and then everything appears by itself.
        </p>
    );
};

const AppLayout = () => {
    const [searching, setSearching] = useState(false);

    useEffect(() => {
        const onKeyDown = (event) => {
            const typing = event.target.closest?.('input, textarea, select');
            if (((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') || (event.key === '/' && !typing)) {
                event.preventDefault();
                setSearching(true);
            }
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, []);

    return (
        <div className="min-h-screen pb-20 lg:pb-0">
            <TopBar onSearch={() => setSearching(true)} />
            <Ticker />
            <main className="mx-auto max-w-[1360px] px-4 pt-6 lg:px-8 lg:pt-8"><WakingNotice /><Page /></main>
            <Footer />
            <BottomNav />
            {searching && <SearchPalette onClose={() => setSearching(false)} />}
        </div>
    );
};

export default AppLayout;
