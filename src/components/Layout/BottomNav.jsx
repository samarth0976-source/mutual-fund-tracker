import { useState } from 'react';
import { Compass, Home, Layers, Menu, PieChart } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { LEGAL, PAGES } from '../../utils/pages';
import { Modal } from '../ui';

const TABS = [['/', 'Home', Home], ['/finder', 'Finder', Compass], ['/market', 'Funds', Layers], ['/portfolio', 'Portfolio', PieChart]];
const MORE = PAGES.filter(page => !TABS.some(([path]) => path === page.path));

/** The menu on phones */
const BottomNav = () => {
    const { user } = useAuth();
    const [open, setOpen] = useState(false);
    const more = user ? MORE : MORE.filter(page => page.path !== '/profile');
    const tab = 'flex flex-1 flex-col items-center gap-1 pb-2 pt-2.5 text-[11px] font-medium transition-colors';
    const close = () => setOpen(false);

    return (
        <>
            <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden">
                {TABS.map(([path, label, Icon]) => (
                    <NavLink key={path} to={path} end={path === '/'} className={({ isActive }) => `${tab} ${isActive ? 'text-primary' : 'text-muted'}`}>
                        <Icon className="h-5 w-5" /> {label}
                    </NavLink>
                ))}
                <button onClick={() => setOpen(true)} aria-label="More pages" className={`${tab} text-muted`}><Menu className="h-5 w-5" /> More</button>
            </nav>
            {open && (
                <Modal title="More" onClose={close}>
                    <div className="grid grid-cols-3 gap-2">
                        {more.map(({ path, label, icon: Icon }) => (
                            <Link key={path} to={path} onClick={close} className="flex flex-col items-center gap-2 rounded-2xl bg-fill px-2 py-4 text-center text-xs font-medium text-text">
                                <Icon className="h-5 w-5 text-primary" /> {label}
                            </Link>
                        ))}
                    </div>
                    <div className="mt-5 flex justify-center gap-5 text-xs text-muted">
                        {LEGAL.map(([label, path]) => <Link key={path} to={path} onClick={close}>{label}</Link>)}
                    </div>
                </Modal>
            )}
        </>
    );
};

export default BottomNav;
