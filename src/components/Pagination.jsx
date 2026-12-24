import { ChevronLeft, ChevronRight } from 'lucide-react';

const Pagination = ({ page, pageSize, total, onChange }) => {
    const pages = Math.ceil(total / pageSize);
    if (pages <= 1) return null;

    // Up to five page numbers around the current one
    const first = Math.max(1, Math.min(page - 2, pages - 4));
    const numbers = Array.from({ length: Math.min(5, pages) }, (_, i) => first + i);
    const button = 'min-w-9 h-9 px-2 rounded-lg text-sm flex items-center justify-center';

    return (
        <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-border">
            <p className="text-sm text-muted">
                {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total.toLocaleString('en-IN')}
            </p>
            <div className="flex items-center gap-1">
                <button onClick={() => onChange(page - 1)} disabled={page === 1} aria-label="Previous page" className={`${button} text-text hover:bg-fill disabled:opacity-40`}>
                    <ChevronLeft className="w-4 h-4" />
                </button>
                {numbers.map(number => (
                    <button key={number} onClick={() => onChange(number)} aria-current={number === page ? 'page' : undefined}
                        className={`${button} ${number === page ? 'bg-primary text-white font-medium' : 'text-text hover:bg-fill'}`}>
                        {number}
                    </button>
                ))}
                <button onClick={() => onChange(page + 1)} disabled={page === pages} aria-label="Next page" className={`${button} text-text hover:bg-fill disabled:opacity-40`}>
                    <ChevronRight className="w-4 h-4" />
                </button>
            </div>
        </nav>
    );
};

export default Pagination;
