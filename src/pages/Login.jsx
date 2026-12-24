import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import AuthPage from '../components/AuthPage';
import Field from '../components/Field';
import { useAuth } from '../contexts/AuthContext';
import { useTitle } from '../hooks/useTitle';

// Why someone was sent here
const REASONS = {
    '/portfolio': 'Your portfolio is private, so sign in to open it.',
    '/watchlist': 'Your watchlists are private, so sign in to open them.',
    '/profile': 'Sign in to open your profile.',
    '/payment': 'Sign in first, so we know which account gets Pro.'
};

const Login = () => {
    const { user, login } = useAuth();
    const { state } = useLocation();
    const [emailOrUsername, setEmailOrUsername] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    useTitle('Sign in');

    // Back to the page they wanted, including its search and order number
    if (user) return <Navigate to={state?.from ? `${state.from.pathname}${state.from.search || ''}` : '/'} replace />;

    const submit = async (event) => {
        event.preventDefault();
        setError('');
        setBusy(true);
        try {
            await login(emailOrUsername, password);
        } catch (err) {
            setError(err.message);
            setBusy(false);
        }
    };

    return (
        <AuthPage title="Welcome back" subtitle={REASONS[state?.from?.pathname] || 'Sign in to see how your money is doing.'} error={error} busy={busy} action="Sign in" onSubmit={submit}
            footer={<>New here? <Link to="/signup" state={state} className="link">Create an account</Link></>}>
            <Field label="Email or username" autoComplete="username" value={emailOrUsername} onChange={(e) => setEmailOrUsername(e.target.value)} />
            <Field label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </AuthPage>
    );
};

export default Login;
