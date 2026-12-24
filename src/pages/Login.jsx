import { useState } from 'react';
import { Lock, Mail } from 'lucide-react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import AuthCard from '../components/AuthCard';
import Field from '../components/Field';
import { useAuth } from '../contexts/AuthContext';

const Login = () => {
    const { user, login } = useAuth();
    const { state } = useLocation();
    const [emailOrUsername, setEmailOrUsername] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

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
        <AuthCard title="Welcome Back" subtitle="Sign in to FundX" error={error} busy={busy} action="Sign In" onSubmit={submit}
            footer={<>Don't have an account? <Link to="/signup" state={state} className="text-primary font-medium hover:underline">Create Account</Link></>}>
            <Field label="Email or username" icon={Mail} autoComplete="username" value={emailOrUsername} onChange={(e) => setEmailOrUsername(e.target.value)} />
            <Field label="Password" icon={Lock} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </AuthCard>
    );
};

export default Login;
