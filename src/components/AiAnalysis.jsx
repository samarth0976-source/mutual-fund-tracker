import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { api } from '../services/api';
import { Alert, Modal, Spinner } from './ui';

const AiAnalysis = ({ fund }) => {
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

    return (
        <section className="bg-secondary/10 border border-secondary/30 p-4 lg:p-6 rounded-xl lg:rounded-2xl">
            <h2 className="text-base lg:text-lg font-bold text-text mb-1 flex items-center gap-2"><Sparkles className="w-5 h-5 text-secondary" /> FundX AI</h2>
            <p className="text-sm text-muted mb-4">A plain-language summary of this fund.</p>
            <button onClick={analyze} className="w-full py-2.5 bg-secondary text-white font-bold rounded-xl hover:opacity-90 transition-opacity">Analyze</button>

            {open && (
                <Modal title="FundX AI analysis" onClose={() => setOpen(false)} className="max-w-2xl">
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
        </section>
    );
};

export default AiAnalysis;
