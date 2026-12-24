import { useState } from 'react';
import { Mail, MapPin, Phone, Send } from 'lucide-react';
import { Link } from 'react-router-dom';
import Field from '../components/Field';
import { Alert } from '../components/ui';
import { SUPPORT_EMAIL, SUPPORT_PHONE } from '../config';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../services/api';

const card = 'bg-surface border border-border rounded-xl lg:rounded-2xl p-5 lg:p-8';

const ContactForm = ({ user }) => {
    const [form, setForm] = useState({ name: user.username, email: user.email, subject: '', message: '' });
    const [status, setStatus] = useState('editing');
    const [error, setError] = useState(null);

    const field = (name) => ({ value: form[name], onChange: (e) => setForm({ ...form, [name]: e.target.value }) });

    const submit = async (event) => {
        event.preventDefault();
        setStatus('sending');
        setError(null);
        try {
            await api('/contact', { method: 'POST', body: form });
            setForm({ ...form, subject: '', message: '' });
            setStatus('sent');
        } catch (err) {
            setError(err.message);
            setStatus('editing');
        }
    };

    if (status === 'sent') {
        return (
            <div role="status">
                <p className="p-4 bg-success/10 rounded-xl text-success mb-4">Thank you. We've received your message and will reply by email.</p>
                <button onClick={() => setStatus('editing')} className="text-sm text-primary hover:underline">Send another message</button>
            </div>
        );
    }

    return (
        <form onSubmit={submit} className="space-y-5">
            {error && <Alert>{error}</Alert>}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <Field label="Your name" maxLength={100} {...field('name')} />
                <Field label="Reply to (email)" type="email" maxLength={200} {...field('email')} />
            </div>
            <Field label="Subject" maxLength={200} {...field('subject')} />
            <Field label="Message" multiline rows={6} maxLength={5000} {...field('message')} />
            <button type="submit" disabled={status === 'sending'} className="w-full flex items-center justify-center gap-2 px-6 py-3 bg-primary text-white font-medium rounded-xl hover:opacity-90 disabled:opacity-50">
                <Send className="w-5 h-5" /> {status === 'sending' ? 'Sending...' : 'Send message'}
            </button>
        </form>
    );
};

const DETAILS = [
    [Mail, 'Email', SUPPORT_EMAIL],
    [Phone, 'Phone', SUPPORT_PHONE],
    [MapPin, 'Address', 'Mumbai, Maharashtra, India']
].filter(([, , value]) => value);

const Contact = () => {
    const { user } = useAuth();

    return (
        <div className="space-y-4 lg:space-y-6">
            <div>
                <h1 className="text-xl lg:text-2xl font-bold text-text mb-1">Contact Us</h1>
                <p className="text-muted text-sm">Questions, problems or refunds: send us a message.</p>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 lg:gap-6">
                <section className={`${card} lg:col-span-2`}>
                    {user ? <ContactForm key={user.id} user={user} /> : (
                        <p className="text-sm text-muted">Please <Link to="/login" state={{ from: { pathname: '/contact' } }} className="text-primary hover:underline">sign in</Link> to send us a message.</p>
                    )}
                </section>
                <section className={`${card} h-fit space-y-4`}>
                    {DETAILS.map(([Icon, label, value]) => (
                        <div key={label} className="flex items-start gap-4">
                            <Icon className="w-5 h-5 text-primary mt-0.5" />
                            <div><p className="text-sm text-muted">{label}</p><p className="text-text break-words">{value}</p></div>
                        </div>
                    ))}
                </section>
            </div>
        </div>
    );
};

export default Contact;
