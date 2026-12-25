import { useState } from 'react';
import { ChevronDown, Minus, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Verdict } from '../pages/finder/parts';
import { formatNumber, formatPrice } from '../utils/format';
import { Avatar, Return } from './ui';

const TIME = { year: 'a year', months: 'three months' };

/** Where the price may go: from the stop-loss to the target, with the usual result marked */
const Levels = ({ price, levels, horizon, evidence }) => {
    const { target, stop, middle, buyBelow, targetPercent, stopPercent } = levels;
    const [low, high] = [Math.min(stop, levels.low), Math.max(target, middle)];
    const at = (value) => `${Math.max(0, Math.min(100, ((value - low) / (high - low)) * 100))}%`;
    return (
        <div>
            <div className="relative mx-1 mb-1 mt-2 h-2 rounded-full bg-fill">
                <span className="absolute inset-y-0 rounded-l-full bg-danger/60" style={{ left: at(stop), right: `calc(100% - ${at(price)})` }} />
                <span className="absolute inset-y-0 rounded-r-full bg-success/60" style={{ left: at(price), right: `calc(100% - ${at(target)})` }} />
                <span className="absolute top-1/2 h-4 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-text" style={{ left: at(price) }} />
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
                {[
                    ['Stop-loss', formatPrice(stop), `−${stopPercent}%. ${Math.round(evidence.levels.reachedStop)} of 100 fell this far`],
                    ['Buy below', formatPrice(buyBelow), 'Above this, wait for the next list'],
                    ['Usual result', formatPrice(middle), `Half did better in ${TIME[horizon]}`],
                    ['Target', formatPrice(target), `+${targetPercent}%. ${Math.round(evidence.levels.reachedTarget)} of 100 got here`]
                ].map(([label, value, hint]) => (
                    <div key={label}><dt className="text-xs text-muted">{label}</dt><dd className="mt-0.5 font-semibold tabular-nums text-text">{value}</dd><dd className="text-xs text-muted">{hint}</dd></div>
                ))}
            </dl>
        </div>
    );
};

const Points = ({ title, items, icon: Icon, tone }) => items.length > 0 && (
    <div>
        <h4 className="mb-2 text-sm font-semibold text-text">{title}</h4>
        <ul className="space-y-1.5 text-sm text-muted">{items.map(text => <li key={text} className="flex gap-2"><Icon className={`mt-0.5 h-4 w-4 flex-shrink-0 ${tone}`} />{text}.</li>)}</ul>
    </div>
);

/** Everything behind a rating */
export const ShareDetails = ({ share, horizon, evidence }) => (
    <div className="space-y-5">
        {share.verdict === 'buy' && <Levels price={share.price} levels={share.levels} horizon={horizon} evidence={evidence} />}
        <div className="grid gap-5 sm:grid-cols-2">
            <Points title="What speaks for it" items={share.reasons} icon={Plus} tone="text-success" />
            <Points title="What speaks against it" items={share.risks} icon={Minus} tone="text-danger" />
        </div>
        <dl className="grid grid-cols-3 gap-3 rounded-xl bg-fill px-4 py-3 text-sm">
            {[['Price strength', share.strength], ['Value for money', share.value], ['Model', share.expected]].map(([label, value]) => (
                <div key={label}><dt className="text-xs text-muted">{label}</dt><dd className="font-semibold tabular-nums text-text">{value}<span className="font-normal text-muted"> / 100</span></dd></div>
            ))}
        </dl>
    </div>
);

/** A share in a list, which opens to show why */
const SharePick = ({ share, horizon, evidence, place }) => {
    const [open, setOpen] = useState(false);
    return (
        <li>
            <button onClick={() => setOpen(!open)} aria-expanded={open} className="grid w-full grid-cols-[auto_1fr_auto_auto] items-center gap-x-3 px-4 py-3.5 text-left transition-colors hover:bg-fill lg:grid-cols-[1.5rem_auto_1fr_8rem_7rem_auto_auto] lg:gap-x-4 lg:px-6">
                <span className="hidden text-sm tabular-nums text-muted lg:block">{place}</span>
                <Avatar name={share.name} />
                <span className="min-w-0"><span className="block truncate text-sm font-medium text-text">{share.name}</span><span className="block truncate text-xs text-muted">{(share.verdict === 'avoid' ? share.risks : share.reasons)[0] || share.sector}</span></span>
                <span className="hidden text-right text-sm tabular-nums lg:block">{share.verdict === 'buy' && <><span className="block text-xs text-muted">Target</span><span className="font-medium text-success">{formatPrice(share.levels.target)}</span></>}</span>
                <span className="text-right text-sm tabular-nums"><span className="block font-medium">{formatPrice(share.price)}</span><Return value={share.changePercent} className="text-xs" /></span>
                <span className="hidden lg:block"><Verdict value={share.verdict} /></span>
                <ChevronDown className={`h-4 w-4 text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
            {open && (
                <div className="border-t border-border bg-background/60 px-4 py-5 lg:px-6">
                    <ShareDetails share={share} horizon={horizon} evidence={evidence} />
                    <div className="mt-5 flex flex-wrap items-center gap-3">
                        <Link to={`/stock/${encodeURIComponent(share.symbol)}`} className="button-main !px-4 !py-2">Chart, results and stop-loss tester</Link>
                        <p className="text-xs text-muted">Scores {formatNumber(share.score, 0)} of 100. {share.sector}{share.pe ? `, P/E ${formatNumber(share.pe, 1)}` : ''}.</p>
                    </div>
                </div>
            )}
        </li>
    );
};

export default SharePick;
