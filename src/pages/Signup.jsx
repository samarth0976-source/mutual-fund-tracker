import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import AuthPage from '../components/AuthPage';
import Field from '../components/Field';
import { useAuth } from '../contexts/AuthContext';
import { useTitle } from '../hooks/useTitle';

const MIN_LENGTH = 6;

/** 0 to 4, from the length and the kinds of characters */
const strengthOf = (password) => {
    if (password.length < MIN_LENGTH) return 0;
    const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z\d]/].filter(kind => kind.test(password)).length;
    return Math.min(4, 1 + (password.length >= 10) + (password.length >= 14) + (kinds >= 3));
};

const STRENGTHS = [`At least ${MIN_LENGTH} characters`, 'Weak', 'Fair', 'Good', 'Strong'];
const COLORS = ['bg-border', 'bg-danger', 'bg-warning', 'bg-success', 'bg-success'];

const Strength = ({ password }) => {
    const strength = strengthOf(password);
    return (
        <div className="!mt-2 flex items-center gap-3" aria-live="polite">
            <span className="flex flex-1 gap-1" aria-hidden="true">
                {[1, 2, 3, 4].map(step => <span key={step} className={`h-1 flex-1 rounded-full transition-colors ${step <= strength ? COLORS[strength] : 'bg-border'}`} />)}
            </span>
            <span className="text-xs text-muted">{STRENGTHS[strength]}</span>
        </div>
    );
};

const Signup = () => {
    const { user, signup } = useAuth();
    const { state } = useLocation();
    const [form, setForm] = useState({ username: '', email: '', password: '' });
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    useTitle('Create an account');

    if (user) return <Navigate to={state?.from ? `${state.from.pathname}${state.from.search || ''}` : '/'} replace />;

    const field = (name) => ({ value: form[name], onChange: (e) => setForm({ ...form, [name]: e.target.value }) });

    const submit = async (event) => {
        event.preventDefault();
        setError('');
        setBusy(true);
        try {
            await signup(form.username, form.email, form.password);
        } catch (err) {
            setError(err.message);
            setBusy(false);
        }
    };

    return (
        <AuthPage title="Start tracking" subtitle="All your investments in one place. Free." error={error} busy={busy} action="Create account" onSubmit={submit}
            footer={<>Already have an account? <Link to="/login" state={state} className="link">Sign in</Link></>}>
            <Field label="Username" autoComplete="username" minLength={3} maxLength={30} {...field('username')} />
            <Field label="Email" type="email" autoComplete="email" {...field('email')} />
            <Field label="Password" type="password" autoComplete="new-password" minLength={MIN_LENGTH} {...field('password')} />
            <Strength password={form.password} />
        </AuthPage>
    );
};

export default Signup;
