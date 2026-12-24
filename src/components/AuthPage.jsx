import { useState } from 'react';
import { ArrowRight, Monitor, Moon, Sun } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTheme } from '../contexts/ThemeContext';
import { LEGAL } from '../utils/pages';
import { Logo } from './Layout/TopBar';
import TimeMachine from './TimeMachine';
import { Alert } from './ui';

const FUNDS = [['122639', 'Parag Parikh Flexi Cap'], ['118989', 'HDFC Mid Cap'], ['120828', 'Quant Small Cap']];
const NEXT_THEME = { system: 'light', light: 'dark', dark: 'system' };
const THEME_ICONS = { system: Monitor, light: Sun, dark: Moon };

const ThemeButton = () => {
    const { choice, setChoice } = useTheme();
    const Icon = THEME_ICONS[choice];
    return <button onClick={() => setChoice(NEXT_THEME[choice])} aria-label={`Theme: ${choice}. Change`} title={`Theme: ${choice}`} className="icon-button"><Icon className="h-5 w-5" /></button>;
};

const Showcase = () => {
    const [fund, setFund] = useState(FUNDS[0]);
    return (
        <aside className="flex flex-col justify-center border-t border-border bg-surface px-5 py-12 sm:px-10 lg:border-l lg:border-t-0 xl:px-16">
            <div className="mx-auto w-full max-w-xl">
                <h2 className="font-display text-3xl font-semibold leading-[1.08] sm:text-4xl tracking-tight text-text xl:text-5xl">If you had started back then</h2>
                <p className="mt-3 text-muted">Move the slider. These are real prices, not a forecast.</p>
                <div className="mt-8 flex flex-wrap gap-2" role="group" aria-label="Fund">
                    {FUNDS.map(item => (
                        <button key={item[0]} onClick={() => setFund(item)} aria-pressed={item === fund}
                            className={`rounded-full border px-4 py-2 text-sm transition ${item === fund ? 'border-ink bg-ink text-on-ink' : 'border-border text-muted hover:text-text'}`}>{item[1]}</button>
                    ))}
                </div>
                <div className="mt-6 rounded-3xl border border-border bg-background p-4 sm:p-6">
                    <TimeMachine key={fund[0]} code={fund[0]} name={fund[1]} compact />
                </div>
                <p className="mt-4 text-xs text-muted">Direct growth plans, before tax. Past returns don't guarantee future results.</p>
            </div>
        </aside>
    );
};

/** The frame shared by the sign in and sign up pages */
const AuthPage = ({ title, subtitle, error, busy, action, onSubmit, footer, children }) => (
    <div className="grid min-h-screen lg:grid-cols-[minmax(420px,1fr)_1.25fr]">
        <div className="flex flex-col px-5 py-5 sm:px-10">
            <div className="flex items-center justify-between"><Logo /><ThemeButton /></div>
            <main className="page-enter mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
                <h1 className="font-display text-4xl font-semibold tracking-tight text-text">{title}</h1>
                <p className="mt-2 text-muted">{subtitle}</p>
                <form onSubmit={onSubmit} className="mt-8 space-y-4">
                    {error && <Alert>{error}</Alert>}
                    {children}
                    <button type="submit" disabled={busy} className="button-main group w-full !py-3.5 text-base">
                        {busy ? 'Please wait...' : <>{action} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></>}
                    </button>
                </form>
                <p className="mt-6 text-sm text-muted">{footer}</p>
                <p className="mt-2 text-sm text-muted">Just looking? <Link to="/" className="link">Explore without an account</Link></p>
            </main>
            <nav aria-label="Legal" className="flex flex-wrap gap-5 text-xs text-muted">
                {LEGAL.map(([label, path]) => <Link key={path} to={path} className="hover:text-text">{label}</Link>)}
            </nav>
        </div>
        <Showcase />
    </div>
);

export default AuthPage;
