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
                    className="field"
                />
                <div className="flex gap-3">
                    <button type="button" onClick={onClose} className="button-quiet flex-1">Cancel</button>
                    <button type="submit" disabled={saving || !name.trim()} className="button-main flex-1">
                        {saving ? 'Saving...' : action}
                    </button>
                </div>
            </form>
        </Modal>
    );
};

export default NameDialog;
