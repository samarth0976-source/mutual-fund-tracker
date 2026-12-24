import { Suspense, useState } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { Spinner } from '../ui';
import Header from './Header';
import Sidebar from './Sidebar';

const Page = () => <Suspense fallback={<Spinner />}><Outlet /></Suspense>;

/** Pages anyone can read, such as the terms. Signed-in visitors keep the normal menus. */
const VisitorLayout = () => (
    <div className="min-h-screen bg-background text-text">
        <header className="h-16 border-b border-border px-4 lg:px-8 flex items-center justify-between">
            <Link to="/" className="flex items-center gap-3">
                <img src="/icons/icon-96.png" alt="" className="w-9 h-9 rounded-lg" />
                <span className="text-xl font-bold tracking-wider">Fund<span className="text-primary">X</span></span>
            </Link>
            <Link to="/login" className="px-4 py-2 rounded-lg bg-primary text-white text-sm font-medium">Sign in</Link>
        </header>
        <main className="p-4 lg:p-8 max-w-5xl mx-auto"><Page /></main>
    </div>
);

const AppLayout = () => {
    const { user } = useAuth();
    const [menuOpen, setMenuOpen] = useState(false);

    if (!user) return <VisitorLayout />;
    return (
        <div className="min-h-screen bg-background text-text">
            <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} />
            <div className="lg:ml-64">
                <Header onOpenMenu={() => setMenuOpen(true)} />
                <main className="p-4 lg:p-8"><Page /></main>
            </div>
        </div>
    );
};

export default AppLayout;
