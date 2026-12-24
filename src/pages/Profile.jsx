import { useState } from 'react';
import { Calendar, CreditCard, Key, Mail, User } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import Field from '../components/Field';
import { Alert, Modal } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../services/api';
import { payForPro } from '../services/payments';
import { formatDate } from '../utils/format';

const card = 'bg-surface border border-border rounded-xl lg:rounded-2xl p-4 lg:p-6';
const primaryButton = 'px-4 py-2.5 bg-primary text-white text-sm font-medium rounded-xl hover:opacity-90 disabled:opacity-50';

const Subscription = ({ user }) => {
    const navigate = useNavigate();
    const [error, setError] = useState(null);
    const [paying, setPaying] = useState(false);

    const renew = async () => {
        setPaying(true);
        setError(null);
        try {
            navigate(`/payment/status?order_id=${await payForPro({ renew: true })}`);
        } catch (err) {
            setError(err.message);
            setPaying(false);
        }
    };

    if (!user.isPro) {
        return (
            <section className={card}>
                <h2 className="text-lg font-bold text-text mb-1">Free account</h2>
                <p className="text-sm text-muted mb-4">Pro adds quick fund search on every page.</p>
                <Link to="/payment" className={`${primaryButton} inline-block`}>See Pro</Link>
            </section>
        );
    }

    const expiring = user.isGracePeriod || user.daysRemaining <= 5;
    return (
        <section className={card}>
            <h2 className="text-lg font-bold text-text mb-4">Pro subscription</h2>
            {/* Pro given by the owner has no end date */}
            {user.subscriptionExpiry ? (
                <div className="space-y-4">
                    <div className="flex flex-wrap gap-x-10 gap-y-3">
                        <div>
                            <p className="text-xs text-muted mb-1">{user.isGracePeriod ? 'Ended on' : 'Active until'}</p>
                            <p className="text-text font-medium flex items-center gap-2"><Calendar className="w-4 h-4 text-primary" /> {formatDate(user.subscriptionExpiry)}</p>
                        </div>
                        <div>
                            <p className="text-xs text-muted mb-1">Days left</p>
                            <p className={`font-bold ${expiring ? 'text-danger' : 'text-success'}`}>{user.daysRemaining}</p>
                        </div>
                    </div>
                    {user.isGracePeriod && <Alert>Your subscription has ended. Renew within 24 hours to keep Pro.</Alert>}
                    {error && <Alert>{error}</Alert>}
                    {expiring && (
                        <button onClick={renew} disabled={paying} className={`${primaryButton} flex items-center gap-2`}>
                            <CreditCard className="w-4 h-4" /> {paying ? 'Opening payment...' : 'Renew for ₹50'}
                        </button>
                    )}
                </div>
            ) : <p className="text-sm text-muted">Your Pro access has no end date.</p>}
        </section>
    );
};

const PasswordForm = ({ onDone, onClose }) => {
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [error, setError] = useState(null);
    const [saving, setSaving] = useState(false);

    const submit = async (event) => {
        event.preventDefault();
        setSaving(true);
        setError(null);
        try {
            await api('/auth/password', { method: 'POST', body: { currentPassword, newPassword } });
            onDone();
        } catch (err) {
            setError(err.message);
            setSaving(false);
        }
    };

    return (
        <Modal title="Change password" onClose={onClose}>
            <form onSubmit={submit} className="space-y-4">
                {error && <Alert>{error}</Alert>}
                <Field label="Current password" type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
                <Field label="New password (at least 6 characters)" type="password" autoComplete="new-password" minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
                <button type="submit" disabled={saving} className={`${primaryButton} w-full`}>{saving ? 'Saving...' : 'Change password'}</button>
            </form>
        </Modal>
    );
};

const DeleteAccount = ({ onClose }) => {
    const { logout } = useAuth();
    const [confirmation, setConfirmation] = useState('');
    const [error, setError] = useState(null);
    const [deleting, setDeleting] = useState(false);

    const submit = async (event) => {
        event.preventDefault();
        setDeleting(true);
        try {
            await api('/auth/account', { method: 'DELETE' });
            logout();
        } catch (err) {
            setError(err.message);
            setDeleting(false);
        }
    };

    return (
        <Modal title="Delete account" onClose={onClose}>
            <form onSubmit={submit} className="space-y-4">
                <p className="text-sm text-muted">This permanently deletes your account, watchlists and any remaining Pro time. It can't be undone.</p>
                {error && <Alert>{error}</Alert>}
                <Field label="Type DELETE to confirm" autoComplete="off" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />
                <button type="submit" disabled={deleting || confirmation !== 'DELETE'} className="w-full px-4 py-2.5 rounded-xl bg-danger text-white font-medium disabled:opacity-50">
                    {deleting ? 'Deleting...' : 'Delete my account'}
                </button>
            </form>
        </Modal>
    );
};

const Profile = () => {
    const { user } = useAuth();
    const [dialog, setDialog] = useState(null);
    const [message, setMessage] = useState(null);
    const closeDialog = () => setDialog(null);

    return (
        <div className="max-w-3xl space-y-4 lg:space-y-6">
            <h1 className="text-xl lg:text-2xl font-bold text-text">My Profile</h1>
            {message && <p role="status" className="p-3 rounded-xl bg-success/10 text-success text-sm">{message}</p>}

            <section className={card}>
                <dl className="space-y-4">
                    {[[User, 'Username', user.username], [Mail, 'Email', user.email]].map(([Icon, label, value]) => (
                        <div key={label} className="flex items-center gap-4">
                            <Icon className="w-5 h-5 text-muted flex-shrink-0" />
                            <div className="min-w-0"><dt className="text-xs text-muted">{label}</dt><dd className="text-text truncate">{value}</dd></div>
                        </div>
                    ))}
                </dl>
                <button onClick={() => { setMessage(null); setDialog('password'); }} className="mt-5 flex items-center gap-2 text-sm font-medium text-primary hover:underline">
                    <Key className="w-4 h-4" /> Change password
                </button>
            </section>

            <Subscription user={user} />

            <section className={`${card} border-danger/30`}>
                <h2 className="text-lg font-bold text-danger mb-1">Delete account</h2>
                <p className="text-sm text-muted mb-4">Removes your account and everything saved in it.</p>
                <button onClick={() => setDialog('delete')} className="px-4 py-2.5 text-sm text-danger border border-danger/50 hover:bg-danger/10 rounded-xl font-medium">Delete account</button>
            </section>

            {dialog === 'password' && <PasswordForm onClose={closeDialog} onDone={() => { closeDialog(); setMessage('Your password was changed.'); }} />}
            {dialog === 'delete' && <DeleteAccount onClose={closeDialog} />}
        </div>
    );
};

export default Profile;
