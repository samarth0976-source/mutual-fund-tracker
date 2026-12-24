import { useState } from 'react';
import { Alert, Modal } from './ui';

/** Asks for a watchlist name. `onSave` may throw to show an error. */
const NameDialog = ({ title, action, initial = '', onSave, onClose }) => {
    const [name, setName] = useState(initial);
    const [error, setError] = useState(null);
    const [saving, setSaving] = useState(false);

    const submit = async (event) => {
        event.preventDefault();
        setSaving(true);
        try {
            await onSave(name.trim());
            onClose();
        } catch (err) {
            setError(err.message);
            setSaving(false);
        }
    };

    return (
        <Modal title={title} onClose={onClose}>
            <form onSubmit={submit} className="space-y-4">
                {error && <Alert>{error}</Alert>}
                <input
                    autoFocus type="text" value={name} maxLength={60} aria-label="Watchlist name" placeholder="For example: Long term"
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-4 py-3 bg-background border border-border rounded-xl text-text placeholder:text-muted focus:outline-none focus:border-primary"
                />
                <div className="flex gap-3">
                    <button type="button" onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl border border-border text-muted hover:text-text">Cancel</button>
                    <button type="submit" disabled={saving || !name.trim()} className="flex-1 px-4 py-2.5 rounded-xl bg-primary text-white font-medium disabled:opacity-50">
                        {saving ? 'Saving...' : action}
                    </button>
                </div>
            </form>
        </Modal>
    );
};

export default NameDialog;
