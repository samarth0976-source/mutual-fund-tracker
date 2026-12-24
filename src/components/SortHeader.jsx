import { ArrowDown, ArrowUp } from 'lucide-react';

const SortHeader = ({ label, field, sort, onSort, align = 'text-right' }) => {
    const active = sort.key === field;
    const Arrow = sort.ascending ? ArrowUp : ArrowDown;
    return (
        <th className={`px-4 py-3 font-medium ${align}`} aria-sort={active ? (sort.ascending ? 'ascending' : 'descending') : 'none'}>
            <button onClick={() => onSort(field)} className={`inline-flex items-center gap-1 whitespace-nowrap hover:text-text ${active ? 'text-text' : ''}`}>
                {label} {active && <Arrow className="w-3 h-3" />}
            </button>
        </th>
    );
};

export default SortHeader;
