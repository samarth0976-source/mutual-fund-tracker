import { Suspense, useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { LEGAL } from '../../utils/pages';
import { Spinner } from '../ui';
import BottomNav from './BottomNav';
import SearchPalette from './SearchPalette';
import Ticker from './Ticker';
import TopBar, { Logo } from './TopBar';

const Page = () => {
    const { pathname } = useLocation();
    return <Suspense fallback={<Spinner />}><div key={pathname} className="page-enter"><Outlet /></div></Suspense>;
};

const Footer = () => (
    <footer className="mx-auto mt-12 flex max-w-[1360px] flex-wrap justify-between gap-x-8 gap-y-3 border-t border-border px-4 py-6 text-xs text-muted lg:px-8">
        <p className="max-w-2xl">FundX shows information, not investment advice. Past returns don't guarantee future results. Prices can be delayed.</p>
        <nav aria-label="Legal" className="flex gap-5">
            {LEGAL.map(([label, path]) => <Link key={path} to={path} className="hover:text-text">{label}</Link>)}
        </nav>
    </footer>
);

/** Pages anyone can read, such as the terms. Signed-in visitors keep the normal menus. */
const VisitorLayout = () => (
    <div className="min-h-screen">
        <header className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 lg:px-8">
            <Logo />
            <Link to="/login" className="button-main">Sign in</Link>
        </header>
        <main className="mx-auto max-w-5xl p-4 lg:p-8"><Page /></main>
        <Footer />
    </div>
);

const AppLayout = () => {
    const { user } = useAuth();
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

    if (!user) return <VisitorLayout />;
    return (
        <div className="min-h-screen pb-20 lg:pb-0">
            <TopBar onSearch={() => setSearching(true)} />
            <Ticker />
            <main className="mx-auto max-w-[1360px] px-4 pt-6 lg:px-8 lg:pt-8"><Page /></main>
            <Footer />
            <BottomNav />
            {searching && <SearchPalette onClose={() => setSearching(false)} />}
        </div>
    );
};

export default AppLayout;
