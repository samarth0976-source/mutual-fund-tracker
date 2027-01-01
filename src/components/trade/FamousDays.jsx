import { useEffect, useRef } from 'react';
import { Building2, FileText, Flag, Globe, HeartPulse, Landmark, Ship, Vote } from 'lucide-react';
import { FAMOUS_DAYS } from '../../data/famous-days.js';
import { formatDate, formatGain } from '../../utils/format';

const ICONS = { Election: Vote, Budget: FileText, Policy: Landmark, Banks: Building2, Covid: HeartPulse, Trade: Ship, World: Globe };

/** Days worth living through again. `played` are earlier sessions, for the best result of each. */
const FamousDays = ({ chosen, played, onChoose }) => {
    const row = useRef(null);
    useEffect(() => { // A link can lead to a day further along
        const card = chosen && row.current?.querySelector(`[data-day="${chosen}"]`);
        if (card) row.current.scrollTo({ left: card.offsetLeft - 16, behavior: 'smooth' });
    }, [chosen]);
    const results = new Map();
    for (const { date, gain } of played) results.set(date, Math.max(gain, results.get(date) ?? -Infinity));
    const done = FAMOUS_DAYS.filter(({ date }) => results.has(date)).length;

    return (
        <section aria-label="Famous days">
            <div className="mb-3 flex items-end justify-between gap-4">
                <div><h2 className="font-display text-lg font-semibold">Famous days</h2><p className="text-sm text-muted">You know what people knew that morning. What would you do?</p></div>
                <p className="flex flex-shrink-0 items-center gap-1.5 text-sm tabular-nums text-muted"><Flag className="h-4 w-4" /> {done} of {FAMOUS_DAYS.length}</p>
            </div>
            <div ref={row} className="no-scrollbar relative -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 py-0.5 lg:-mx-0.5 lg:scroll-px-0.5 lg:px-0.5">
                {FAMOUS_DAYS.map(({ date, kind, title }) => {
                    const Icon = ICONS[kind];
                    const best = results.get(date);
                    return (
                        <button key={date} data-day={date} onClick={() => onChoose(date)} aria-pressed={chosen === date}
                            className={`card flex w-48 flex-shrink-0 snap-start flex-col items-start p-4 text-left transition hover:border-primary/60 active:scale-[0.98] ${chosen === date ? '!border-primary ring-1 ring-primary' : ''}`}>
                            <span className="flex items-center gap-1.5 text-xs text-muted"><Icon className="h-3.5 w-3.5 text-primary" /> {kind}</span>
                            <span className="mt-2 font-display text-base font-semibold leading-snug">{title}</span>
                            <span className="mb-3 mt-1 text-xs text-muted">{formatDate(date)}</span>
                            <span className={`mt-auto text-xs font-medium tabular-nums ${best === undefined ? 'text-muted' : best > 0 ? 'text-success' : best < 0 ? 'text-danger' : 'text-text'}`}>{best === undefined ? 'Not traded yet' : `Your best ${formatGain(best)}`}</span>
                        </button>
                    );
                })}
            </div>
        </section>
    );
};

export default FamousDays;
