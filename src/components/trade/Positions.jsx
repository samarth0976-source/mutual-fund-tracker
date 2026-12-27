import { useMemo, useState } from 'react';
import { formatGain, formatMoney, formatNumber } from '../../utils/format';
import { PageTabs } from '../ui';
import Payoff from './Payoff';

const NAMES = { CE: 'Call', PE: 'Put' };
const tone = (value) => (value > 0 ? 'text-success' : value < 0 ? 'text-danger' : 'text-text');
const shortDate = (date) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Play money: what it is worth, and how it got there. `track` is [[time, rupees]]. */
export const Money = ({ account, track = [] }) => {
    const path = useMemo(() => {
        if (track.length < 2) return null;
        const values = track.map(([, value]) => value);
        const [low, high] = [Math.min(...values, 0), Math.max(...values, 0)];
        const y = (value) => 36 - ((value - low) / (high - low || 1)) * 32;
        return { line: track.map(([, value], i) => `${i ? 'L' : 'M'}${((i / (track.length - 1)) * 200).toFixed(1)} ${y(value).toFixed(1)}`).join(''), zero: y(0) };
    }, [track]);
    return (
        <section className="card p-4 lg:p-5" aria-label="Play money">
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
                <div><p className="text-xs text-muted">Your result, after charges</p>
                    <p className={`font-display text-4xl font-semibold tabular-nums tracking-tight transition-colors ${tone(account.gain)}`} data-testid="result">{formatGain(account.gain)}</p></div>
                {path && <svg viewBox="0 0 200 40" className="h-12 w-40 flex-1 sm:max-w-xs" preserveAspectRatio="none" aria-hidden="true"><line x1="0" x2="200" y1={path.zero} y2={path.zero} stroke="var(--border)" /><path d={path.line} fill="none" stroke={account.gain >= 0 ? 'var(--success)' : 'var(--danger)'} strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg>}
            </div>
            <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
                {[['Play money', formatMoney(account.equity)], ['Free to use', formatMoney(account.free)], ['Charges so far', formatMoney(account.charges)]].map(([label, value]) => <div key={label}><dt className="text-xs text-muted">{label}</dt><dd className="font-semibold tabular-nums">{value}</dd></div>)}
            </dl>
        </section>
    );
};

const TABS = [{ value: 'open', label: 'Open' }, { value: 'payoff', label: 'At expiry' }, { value: 'orders', label: 'Orders' }];

/** Open positions, what they are worth at expiry, and past orders */
const Positions = ({ account, orders, spot, exits = {}, onClose, onCloseAll, canTrade }) => {
    const [tab, setTab] = useState('open');
    const { open } = account;
    const oneExpiry = new Set(open.map(position => position.expiry)).size <= 1;
    return (
        <section className="card overflow-hidden" aria-label="Positions">
            <div className="flex items-center justify-between gap-3 px-4 pt-2 lg:px-5"><PageTabs label="Positions" options={TABS} value={tab} onChange={setTab} />
                {open.length > 1 && <button onClick={onCloseAll} disabled={!canTrade} className="button-quiet !px-3.5 !py-1.5 text-sm">Close all</button>}</div>
            {tab === 'open' && (open.length ? (
                <ul className="divide-y divide-border" data-testid="positions">
                    {open.map(position => (
                        <li key={position.key} className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 px-4 py-3 lg:px-5">
                            <span className="min-w-0"><span className="block text-sm font-medium"><span className={position.units > 0 ? 'text-success' : 'text-danger'}>{position.units > 0 ? 'Bought' : 'Sold'}</span> {Math.abs(position.units)} × {formatNumber(position.strike, 0)} {NAMES[position.kind]}</span>
                                <span className="block text-xs text-muted">At ₹{formatNumber(position.average)}, now {position.price === null ? 'unknown' : `₹${formatNumber(position.price)}`}, ends {shortDate(position.expiry)}{exits[position.key]?.stop ? `, stop ₹${exits[position.key].stop}` : ''}{exits[position.key]?.target ? `, target ₹${exits[position.key].target}` : ''}</span></span>
                            <span className={`text-right font-semibold tabular-nums ${tone(position.gain)}`}>{position.gain === null ? '—' : formatGain(position.gain)}</span>
                            <button onClick={() => onClose(position)} disabled={!canTrade || position.price === null} aria-label={`Close ${formatNumber(position.strike, 0)} ${NAMES[position.kind]}`} className="button-quiet !px-3 !py-1.5 text-sm">Close</button>
                        </li>
                    ))}
                </ul>
            ) : <p className="px-6 py-10 text-center text-sm text-muted">Nothing open. Pick a ready-made trade, or tap a price in the list of options.</p>)}
            {tab === 'payoff' && <div className="p-4 lg:p-5">{!open.length ? <p className="py-6 text-center text-sm text-muted">Open a trade to see what it is worth at expiry.</p> : oneExpiry ? <Payoff positions={open} spot={spot} /> : <p className="py-6 text-center text-sm text-muted">Your options end on different days, so there is no single result to draw.</p>}</div>}
            {tab === 'orders' && (orders.length ? (
                <ul className="max-h-80 divide-y divide-border overflow-y-auto text-sm">{orders.map(order => (
                    <li key={order.id} className="flex items-center justify-between gap-4 px-4 py-2.5 lg:px-5"><span><span className={order.side === 'buy' ? 'text-success' : 'text-danger'}>{order.isExpiry ? 'Ended' : order.side === 'buy' ? 'Bought' : 'Sold'}</span> {order.units} × {formatNumber(order.strike, 0)} {NAMES[order.kind]}<span className="block text-xs text-muted">{order.when}{order.reason ? `, ${order.reason}` : ''}</span></span>
                        <span className="text-right tabular-nums">₹{formatNumber(order.price)}<span className="block text-xs text-muted">charges {formatMoney(order.charges, 0)}</span></span></li>
                ))}</ul>
            ) : <p className="px-6 py-10 text-center text-sm text-muted">No orders yet.</p>)}
        </section>
    );
};

export default Positions;
