import { useState } from 'react';
import { Lock, Mail, User } from 'lucide-react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import AuthCard from '../components/AuthCard';
import Field from '../components/Field';
import { useAuth } from '../contexts/AuthContext';

const Signup = () => {
    const { user, signup } = useAuth();
    const { state } = useLocation();
    const [form, setForm] = useState({ username: '', email: '', password: '', confirmPassword: '' });
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    if (user) return <Navigate to={state?.from ? `${state.from.pathname}${state.from.search || ''}` : '/'} replace />;

    const field = (name) => ({ value: form[name], onChange: (e) => setForm({ ...form, [name]: e.target.value }) });

    const submit = async (event) => {
        event.preventDefault();
        if (form.password !== form.confirmPassword) return setError('Passwords do not match');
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
        <AuthCard title="Create Account" subtitle="Join FundX to track investments" error={error} busy={busy} action="Create Account" onSubmit={submit}
            footer={<>Already have an account? <Link to="/login" state={state} className="text-primary font-medium hover:underline">Sign In</Link></>}>
            <Field label="Username" icon={User} autoComplete="username" minLength={3} maxLength={30} {...field('username')} />
            <Field label="Email address" icon={Mail} type="email" autoComplete="email" {...field('email')} />
            <Field label="Password (at least 6 characters)" icon={Lock} type="password" autoComplete="new-password" minLength={6} {...field('password')} />
            <Field label="Confirm password" icon={Lock} type="password" autoComplete="new-password" {...field('confirmPassword')} />
        </AuthCard>
    );
};

export default Signup;
