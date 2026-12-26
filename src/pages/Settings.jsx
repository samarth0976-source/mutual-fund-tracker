import { Bell, Download, Monitor, Moon, Shield, Sun, User } from 'lucide-react';
import { Link } from 'react-router-dom';
import AlertSettings from '../components/AlertSettings';
import SignInLink from '../components/SignInLink';
import { PageTitle } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useInstallPrompt } from '../hooks/useInstallPrompt';
import { useTitle } from '../hooks/useTitle';

const THEMES = [['light', 'Light', Sun], ['dark', 'Dark', Moon], ['system', 'Same as device', Monitor]];

const Row = ({ icon: Icon, title, children }) => (
    <section className="card p-5 lg:p-6">
        <h2 className="mb-3 flex items-center gap-2.5 font-display text-lg font-semibold"><Icon className="h-5 w-5 text-primary" /> {title}</h2>
        {children}
    </section>
);

const Settings = () => {
    const { choice, setChoice } = useTheme();
    const { user } = useAuth();
    const install = useInstallPrompt();
    useTitle('Settings');

    return (
        <div className="max-w-3xl space-y-5">
            <PageTitle title="Settings" />
            <Row icon={Sun} title="Theme">
                <div className="grid grid-cols-3 gap-3" role="radiogroup" aria-label="Theme">
                    {THEMES.map(([value, label, Icon]) => (
                        <button key={value} role="radio" aria-checked={choice === value} onClick={() => setChoice(value)}
                            className={`flex flex-col items-center gap-2 rounded-2xl border-2 px-2 py-5 text-sm transition ${choice === value ? 'border-primary text-text' : 'border-border text-muted hover:text-text'}`}>
                            <Icon className="h-5 w-5" /> {label}
                        </button>
                    ))}
                </div>
            </Row>
            <Row icon={Bell} title="Alerts">
                {user ? <AlertSettings /> : <p className="text-sm text-muted"><SignInLink className="link">Sign in</SignInLink> to hear when a target is reached, something you own is rated Avoid, or an IPO becomes Apply.</p>}
            </Row>
            {install && (
                <Row icon={Download} title="Install">
                    <p className="mb-4 text-sm text-muted">Put FundX on your home screen and open it like any other app.</p>
                    <button onClick={install} className="button-main">Install app</button>
                </Row>
            )}
            <Row icon={User} title="Account">
                <p className="text-sm text-muted">Change your password, see your subscription or delete your account on your <Link to="/profile" className="link">profile</Link>.</p>
            </Row>
            <Row icon={Shield} title="Privacy">
                <p className="text-sm text-muted">Your account, portfolio and watchlists are stored on our server. Your password is stored only in scrambled (hashed) form. Read the <Link to="/privacy" className="link">privacy policy</Link>.</p>
            </Row>
        </div>
    );
};

export default Settings;
