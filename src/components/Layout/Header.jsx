import { useState } from 'react';
import { CreditCard, LogOut, Menu, Search, User, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useClickOutside } from '../../hooks/useClickOutside';
import FundSearch from './FundSearch';
import News from './News';

const Header = ({ onOpenMenu }) => {
    const { user, logout } = useAuth();
    const [showMenu, setShowMenu] = useState(false);
    const [showSearch, setShowSearch] = useState(false);
    const menuRef = useClickOutside(() => setShowMenu(false));
    const iconButton = 'p-2 rounded-lg text-muted hover:text-text hover:bg-fill transition-colors lg:hidden';
    const menuItem = 'w-full text-left px-4 py-2.5 text-sm flex items-center gap-2 transition-colors';

    return (
        <header className="h-16 lg:h-20 bg-background/80 backdrop-blur-md border-b border-border sticky top-0 z-30 px-4 lg:px-8 flex items-center justify-between gap-2 lg:gap-6">
            <button onClick={onOpenMenu} aria-label="Open menu" className={iconButton}><Menu className="w-6 h-6" /></button>

            <div className={`flex-1 lg:block ${showSearch ? 'block' : 'hidden'}`}>
                <FundSearch onDone={() => setShowSearch(false)} />
            </div>

            <div className="flex items-center gap-1 lg:gap-5">
                <button onClick={() => setShowSearch(!showSearch)} aria-label={showSearch ? 'Close search' : 'Open search'} className={iconButton}>
                    {showSearch ? <X className="w-5 h-5" /> : <Search className="w-5 h-5" />}
                </button>

                {!user.isPro && (
                    <Link to="/payment" className="hidden lg:flex items-center gap-2 bg-gradient-to-r from-yellow-500 to-yellow-600 text-white px-4 py-2 rounded-lg text-sm font-medium">
                        <CreditCard className="w-4 h-4" /> Upgrade to Pro
                    </Link>
                )}

                <News />

                <div className="relative" ref={menuRef}>
                    <button onClick={() => setShowMenu(!showMenu)} aria-label="Account" aria-expanded={showMenu} className="flex items-center gap-3 lg:pl-5 lg:border-l lg:border-border">
                        <span className="text-right hidden lg:block">
                            <span className="block text-sm font-medium text-text">{user.username}</span>
                            <span className={`block text-xs ${user.isPro ? 'text-warning font-bold' : 'text-muted'}`}>
                                {user.isPro ? 'Pro account' : 'Free account'}
                            </span>
                        </span>
                        <span className={`w-9 h-9 rounded-full p-0.5 bg-gradient-to-tr ${user.isPro ? 'from-yellow-400 to-yellow-600' : 'from-primary to-secondary'}`}>
                            <span className="w-full h-full rounded-full bg-surface flex items-center justify-center">
                                <User className="w-4 h-4 text-text" />
                            </span>
                        </span>
                    </button>

                    {showMenu && (
                        <div className="absolute top-full right-0 mt-2 w-56 bg-surface border border-border rounded-xl shadow-xl overflow-hidden py-1 z-50">
                            <div className="px-4 py-3 border-b border-border">
                                <p className="text-sm font-medium text-text truncate">{user.username}</p>
                                <p className="text-xs text-muted truncate">{user.email}</p>
                            </div>
                            <Link to="/profile" onClick={() => setShowMenu(false)} className={`${menuItem} text-text hover:bg-fill`}>
                                <User className="w-4 h-4" /> My profile
                            </Link>
                            {!user.isPro && (
                                <Link to="/payment" onClick={() => setShowMenu(false)} className={`${menuItem} text-warning hover:bg-fill`}>
                                    <CreditCard className="w-4 h-4" /> Upgrade to Pro
                                </Link>
                            )}
                            <button onClick={logout} className={`${menuItem} text-danger hover:bg-danger/10`}>
                                <LogOut className="w-4 h-4" /> Log out
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </header>
    );
};

export default Header;
