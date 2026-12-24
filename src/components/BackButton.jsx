import { ArrowLeft } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';

/** Goes back, or to `fallback` when this was the first page opened. */
const BackButton = ({ fallback }) => {
    const navigate = useNavigate();
    const { key } = useLocation();
    return (
        <button onClick={() => (key === 'default' ? navigate(fallback) : navigate(-1))}
            className="inline-flex items-center gap-2 text-muted hover:text-text transition-colors text-sm">
            <ArrowLeft className="w-4 h-4" /> Back
        </button>
    );
};

export default BackButton;
