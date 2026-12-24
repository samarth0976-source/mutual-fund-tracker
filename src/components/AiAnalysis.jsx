import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useApi } from '../hooks/useApi';
import { api } from '../services/api';
import SignInLink from './SignInLink';
import { Alert, Modal, Section, Spinner } from './ui';

const AiAnalysis = ({ fund }) => {
    const { user } = useAuth();
    const status = useApi('/status');
    const [open, setOpen] = useState(false);
    const [analysis, setAnalysis] = useState(null);
    const [error, setError] = useState(null);

    const analyze = async () => {
        setOpen(true);
        if (analysis) return;
        setError(null);
        try {
            setAnalysis((await api('/ai/analyze', { method: 'POST', body: { fundCode: fund.code } })).analysis);
        } catch (err) {
            setError(err.message);
        }
    };

    // Only offered when the server's AI key works
    if (!status.data?.ai) return null;
    return (
        <Section title="In plain words" subtitle="A summary of this fund, written by AI from the figures on this page">
            <div className="px-4 pb-5 lg:px-6">{user ? <button onClick={analyze} className="button-quiet"><Sparkles className="h-4 w-4" /> Explain this fund</button>
                : <SignInLink className="button-quiet"><Sparkles className="h-4 w-4" /> Sign in to explain this fund</SignInLink>}</div>

            {open && (
                <Modal title="Explained by AI" onClose={() => setOpen(false)} className="sm:max-w-2xl">
                    <p className="mb-4 text-sm font-semibold text-primary">{fund.name}</p>
                    {error && <Alert>{error}</Alert>}
                    {!error && !analysis && <Spinner className="py-10">Reading the fund's data...</Spinner>}
                    {analysis && (
                        <>
                            <p className="text-text whitespace-pre-wrap leading-relaxed">{analysis}</p>
                            <p className="mt-4 text-xs text-muted">Written by AI and may contain mistakes. This is not financial advice.</p>
                        </>
                    )}
                </Modal>
            )}
        </Section>
    );
};

export default AiAnalysis;
