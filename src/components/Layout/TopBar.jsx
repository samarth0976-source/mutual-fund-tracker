import { useState } from 'react';
import { Bookmark, LogOut, PieChart, Search, Settings, Sparkles, User } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useClickOutside } from '../../hooks/useClickOutside';
import { PAGES } from '../../utils/pages';
import SignInLink from '../SignInLink';
import { turnOff } from '../../utils/push';
import { Avatar, Skeleton } from '../ui';
import News from './News';

const MAIN = PAGES.slice(0, 8);
const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent);

export const Logo = () => (
    <Link to="/" className="flex flex-shrink-0 items-center gap-2.5" aria-label="FundX home">
        <img src="/icons/icon-96.png" alt="" className="h-8 w-8 rounded-lg" />
        <span className="font-display text-xl font-bold tracking-tight text-text">FundX</span>
    </Link>
);

const AccountMenu = () => {
    const { user, logout } = useAuth();
    const [open, setOpen] = useState(false);
    const ref = useClickOutside(() => setOpen(false));
    const leave = async () => {
        await turnOff().catch(() => {}); // The next person here shouldn't get this one's alerts
        logout();
    };
    const item = 'flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm text-text transition-colors hover:bg-fill';

    return (
        <div className="relative ml-1" ref={ref}>
            <button onClick={() => setOpen(!open)} aria-label="Account" aria-expanded={open} className="relative block rounded-xl transition hover:opacity-85">
                <Avatar name={user.username} className="h-9 w-9 text-sm" />
                {user.isPro && <span className="absolute -bottom-1 -right-1 rounded-full bg-accent px-1 text-[9px] font-bold leading-[14px] text-[#14211f]">PRO</span>}
            </button>
            {open && (
                <div className="pop-in absolute right-0 top-full z-50 mt-3 w-60 overflow-hidden rounded-2xl border border-border bg-surface py-1.5 shadow-float" onClick={() => setOpen(false)}>
                    <div className="border-b border-border px-4 pb-3 pt-2">
                        <p className="truncate text-sm font-semibold text-text">{user.username}</p>
                        <p className="truncate text-xs text-muted">{user.email}</p>
                    </div>
                    <Link to="/profile" className={item}><User className="h-4 w-4 text-muted" /> My profile</Link>
                    <Link to="/settings" className={item}><Settings className="h-4 w-4 text-muted" /> Settings</Link>
                    {!user.isPro && <Link to="/payment" className={item}><Sparkles className="h-4 w-4 text-warning" /> Upgrade to Pro</Link>}
                    <button onClick={leave} className={`${item} !text-danger`}><LogOut className="h-4 w-4" /> Log out</button>
                </div>
            )}
        </div>
    );
};

/** The account menu, or a way to get one */
const AccountArea = () => {
    const { user, loading, connectionError, retry } = useAuth();
    if (user) return <AccountMenu />;
    if (loading) return <Skeleton className="ml-1 h-9 w-9" />;
    if (connectionError) return <button onClick={retry} className="button-quiet ml-1 !px-3.5 !py-2">Reconnect</button>;
    return (
        <div className="ml-1 flex items-center gap-2">
            <SignInLink className="button-quiet whitespace-nowrap !px-3.5 !py-2">Sign in</SignInLink>
            <SignInLink to="/signup" className="button-main !hidden whitespace-nowrap !px-3.5 !py-2 sm:!inline-flex lg:!hidden xl:!inline-flex">Create account</SignInLink>
        </div>
    );
};

const TopBar = ({ onSearch }) => (
    <header className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1360px] items-center gap-3 px-4 lg:gap-4 lg:px-8">
            <Logo />
            <nav aria-label="Main" className="hidden items-center lg:flex xl:gap-0.5">
                {MAIN.map(({ path, label }) => (
                    <NavLink key={path} to={path} end={path === '/'}
                        className={({ isActive }) => `whitespace-nowrap rounded-full px-2.5 py-1.5 text-sm font-medium transition-colors xl:px-3 ${isActive ? 'bg-fill text-text' : 'text-muted hover:text-text'}`}>
                        {label}
                    </NavLink>
                ))}
            </nav>
            <button onClick={onSearch} aria-label="Search" className="ml-auto flex h-10 items-center gap-2.5 rounded-full border border-border px-3 text-sm text-muted transition hover:border-muted/60 hover:text-text xl:w-48 xl:px-4">
                <Search className="h-4 w-4" />
                <span className="hidden xl:block">Search</span>
                <kbd className="ml-auto hidden rounded-md bg-fill px-1.5 py-0.5 font-sans text-[11px] xl:block">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
            </button>
            <div className="flex items-center">
                {[['/portfolio', 'Portfolio', PieChart], ['/watchlist', 'Watchlist', Bookmark]].map(([path, label, Icon]) => (
                    <NavLink key={path} to={path} title={label} aria-label={label} className={({ isActive }) => `icon-button !hidden lg:!inline-flex ${isActive ? 'bg-fill !text-text' : ''}`}><Icon className="h-5 w-5" /></NavLink>
                ))}
                <News />
                <AccountArea />
            </div>
        </div>
    </header>
);

export default TopBar;
