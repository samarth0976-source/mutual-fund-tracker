import { BarChart3, Bookmark, Flame, LayoutDashboard, LogOut, Settings, Smartphone, TrendingUp, X } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useInstallPrompt } from '../../hooks/useInstallPrompt';

const NAV_ITEMS = [
    { icon: LayoutDashboard, label: 'Dashboard', path: '/' },
    { icon: TrendingUp, label: 'Mutual Funds', path: '/market' },
    { icon: BarChart3, label: 'ETFs', path: '/etf' },
    { icon: Flame, label: 'IPOs', path: '/ipo' },
    { icon: Bookmark, label: 'Watchlist', path: '/watchlist' },
    { icon: Settings, label: 'Settings', path: '/settings' }
];

const LEGAL_ITEMS = [
    { label: 'Contact Us', path: '/contact' },
    { label: 'Terms & Conditions', path: '/terms' },
    { label: 'Refunds & Cancellations', path: '/refunds' },
    { label: 'Privacy Policy', path: '/privacy' }
];

const Sidebar = ({ open, onClose }) => {
    const { logout } = useAuth();
    const { pathname } = useLocation();
    const install = useInstallPrompt();

    const linkClass = (path) => (pathname === path
        ? 'bg-primary/10 text-primary'
        : 'text-muted hover:bg-fill hover:text-text');

    return (
        <>
            {open && <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 lg:hidden" onClick={onClose} />}

            <aside className={`fixed left-0 top-0 h-dvh w-64 bg-surface border-r border-border flex flex-col z-50
                transition-[transform,visibility] duration-300 lg:visible lg:translate-x-0
                ${open ? 'visible translate-x-0' : 'invisible -translate-x-full'}`}>
                <div className="p-4 lg:p-6 flex items-center justify-between">
                    <Link to="/" onClick={onClose} className="flex items-center gap-3 hover:opacity-80 transition-opacity">
                        <img src="/icons/icon-96.png" alt="" className="w-9 h-9 rounded-lg" />
                        <span className="text-xl font-bold tracking-wider text-text">Fund<span className="text-primary">X</span></span>
                    </Link>
                    <button onClick={onClose} aria-label="Close menu" className="p-2 rounded-lg text-muted hover:text-text lg:hidden">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <nav className="flex-1 overflow-y-auto px-4 py-2 space-y-1" aria-label="Main">
                    {NAV_ITEMS.map(({ icon: Icon, label, path }) => (
                        <Link key={path} to={path} onClick={onClose} aria-current={pathname === path ? 'page' : undefined}
                            className={`flex items-center gap-3 px-4 py-3 rounded-xl font-medium transition-colors ${linkClass(path)}`}>
                            <Icon className="w-5 h-5" /> {label}
                        </Link>
                    ))}
                    <p className="text-xs font-semibold text-muted uppercase tracking-wider px-4 pt-6 pb-1">Help & legal</p>
                    {LEGAL_ITEMS.map(({ label, path }) => (
                        <Link key={path} to={path} onClick={onClose}
                            className={`block px-4 py-2 rounded-lg text-sm transition-colors ${linkClass(path)}`}>
                            {label}
                        </Link>
                    ))}
                </nav>

                <div className="p-4 border-t border-border space-y-1">
                    {install && (
                        <button onClick={install} className="flex items-center gap-3 px-4 py-3 w-full rounded-xl font-medium text-primary bg-primary/10 hover:bg-primary/20 transition-colors">
                            <Smartphone className="w-5 h-5" /> Install app
                        </button>
                    )}
                    <button onClick={logout} className="flex items-center gap-3 px-4 py-3 w-full rounded-xl font-medium text-muted hover:bg-danger/10 hover:text-danger transition-colors">
                        <LogOut className="w-5 h-5" /> Log out
                    </button>
                </div>
            </aside>
        </>
    );
};

export default Sidebar;
