import { Moon, Shield, Sun, User } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTheme } from '../contexts/ThemeContext';

const Section = ({ icon: Icon, title, children }) => (
    <section className="bg-surface border border-border rounded-xl p-5 lg:p-6">
        <h2 className="text-lg font-semibold text-text mb-3 flex items-center gap-2"><Icon className="w-5 h-5 text-primary" /> {title}</h2>
        {children}
    </section>
);

const Settings = () => {
    const { theme, toggleTheme } = useTheme();
    const isDark = theme === 'dark';

    return (
        <div className="max-w-3xl space-y-4 lg:space-y-6">
            <h1 className="text-xl lg:text-2xl font-bold text-text">Settings</h1>

            <Section icon={isDark ? Moon : Sun} title="Appearance">
                <div className="flex items-center justify-between gap-4">
                    <p id="dark-mode" className="text-sm text-muted">Dark mode</p>
                    <button onClick={toggleTheme} role="switch" aria-checked={isDark} aria-labelledby="dark-mode"
                        className={`relative h-7 w-12 rounded-full transition-colors ${isDark ? 'bg-primary' : 'bg-gray-400'}`}>
                        <span className={`absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${isDark ? 'translate-x-5' : ''}`} />
                    </button>
                </div>
            </Section>

            <Section icon={User} title="Account">
                <p className="text-sm text-muted">
                    Change your password, see your subscription or delete your account on your <Link to="/profile" className="text-primary hover:underline">profile</Link>.
                </p>
            </Section>

            <Section icon={Shield} title="Privacy">
                <p className="text-sm text-muted">
                    Your account and watchlists are stored on our server. Your password is stored only in scrambled (hashed) form.
                    Read the <Link to="/privacy" className="text-primary hover:underline">privacy policy</Link>.
                </p>
            </Section>
        </div>
    );
};

export default Settings;
