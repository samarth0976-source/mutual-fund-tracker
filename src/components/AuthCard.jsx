import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Alert } from './ui';

/** The frame shared by the sign in and sign up pages */
const AuthCard = ({ title, subtitle, error, busy, action, onSubmit, footer, children }) => (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
        <main className="w-full max-w-md bg-surface border border-border rounded-2xl p-6 lg:p-8 shadow-2xl">
            <div className="text-center mb-6">
                <img src="/icons/icon-192.png" alt="FundX" className="w-14 h-14 mx-auto mb-4 rounded-xl" />
                <h1 className="text-2xl lg:text-3xl font-bold text-text mb-1">{title}</h1>
                <p className="text-sm text-muted">{subtitle}</p>
            </div>
            <form onSubmit={onSubmit} className="space-y-5">
                {error && <Alert>{error}</Alert>}
                {children}
                <button type="submit" disabled={busy} className="w-full bg-primary hover:opacity-90 text-white font-bold py-3 rounded-xl disabled:opacity-50 flex items-center justify-center gap-2">
                    {busy ? 'Please wait...' : <>{action} <ArrowRight className="w-5 h-5" /></>}
                </button>
            </form>
            <p className="mt-6 text-center text-sm text-muted">{footer}</p>
        </main>
        <nav aria-label="Legal" className="mt-6 flex flex-wrap justify-center gap-4 text-xs text-muted">
            {[['Contact', '/contact'], ['Terms', '/terms'], ['Refunds', '/refunds'], ['Privacy', '/privacy']].map(([label, path]) => (
                <Link key={path} to={path} className="hover:text-text">{label}</Link>
            ))}
        </nav>
    </div>
);

export default AuthCard;
