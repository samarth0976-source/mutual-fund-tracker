import { useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import { STRATEGIES, strikeNear } from '../../../lib/desk.js';
import { chargesOf, fillPrice, STRIKE_STEP } from '../../../lib/options.js';
import { formatMoney, formatNumber } from '../../utils/format';
import { Alert } from '../ui';
import Payoff from './Payoff';

const NAMES = { CE: 'Call', PE: 'Put' };

const Stepper = ({ value, onChange, max }) => (
    <div className="flex items-center gap-1">
        <button type="button" onClick={() => onChange(Math.max(1, value - 1))} aria-label="Fewer lots" className="icon-button !h-9 !w-9 border border-border"><Minus className="h-4 w-4" /></button>
        <span className="w-12 text-center font-semibold tabular-nums" aria-live="polite">{value}</span>
        <button type="button" onClick={() => onChange(Math.min(max, value + 1))} aria-label="More lots" className="icon-button !h-9 !w-9 border border-border"><Plus className="h-4 w-4" /></button>
    </div>
);

/** The order that is being made: one option, or the legs of a ready-made trade */
const Ticket = ({ ticket, setTicket, priceOf, spot, lot, expiry, onPlace, canTrade, why }) => {
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const [stop, setStop] = useState('');
    const [target, setTarget] = useState('');
    const { legs, lots, name } = ticket;
    const units = lots * lot;
    const priced = legs.map(leg => {
        const last = priceOf(leg.kind, leg.strike);
        return { ...leg, price: last ? fillPrice(last, leg.side) : null };
    });
    const isReady = priced.every(leg => leg.price);
    const net = isReady ? priced.reduce((sum, leg) => sum + (leg.side === 'buy' ? 1 : -1) * leg.price * units, 0) : null;
    const costs = isReady ? priced.reduce((sum, leg) => sum + chargesOf({ side: leg.side, price: leg.price, units }), 0) : 0;
    const positions = priced.map(leg => ({ ...leg, expiry, units: leg.side === 'buy' ? units : -units, average: leg.price || 0 }));
    const single = legs.length === 1 ? legs[0] : null;
    const change = (next) => {
        setError(null);
        setTicket({ ...ticket, ...next });
    };

    const place = async () => {
        setBusy(true);
        const exits = single ? { stop: Number(stop) || null, target: Number(target) || null } : null;
        const [low, high] = single?.side === 'buy' ? [exits.stop, exits.target] : [exits?.target, exits?.stop];
        const problem = exits && ((low && low >= priced[0].price) || (high && high <= priced[0].price))
            ? `The price was ₹${formatNumber(priced[0].price)} when you tapped. The stop-loss must be ${single.side === 'buy' ? 'below it, and the target above' : 'above it, and the target below'}` : await onPlace(legs, lots, exits);
        setBusy(false);
        setError(problem);
        if (!problem) setTicket(null);
    };

    return (
        <section className="card pop-in p-4 lg:p-5" aria-label="Order" data-testid="ticket">
            <div className="flex items-start justify-between gap-3">
                <h2 className="font-display text-lg font-semibold">{name || `${formatNumber(single.strike, 0)} ${NAMES[single.kind]}`}</h2>
                <button onClick={() => setTicket(null)} aria-label="Close the order" className="icon-button -mr-2 -mt-1.5"><X className="h-4 w-4" /></button>
            </div>
            {single && (
                <div className="mt-2 grid grid-cols-2 gap-1 rounded-full bg-fill p-1" role="group" aria-label="Side">
                    {[['buy', 'Buy', 'bg-success'], ['sell', 'Sell', 'bg-danger']].map(([side, label, tone]) => <button key={side} onClick={() => change({ legs: [{ ...single, side }] })} aria-pressed={single.side === side} className={`rounded-full py-1.5 text-sm font-semibold transition ${single.side === side ? `${tone} text-white dark:text-[#0b1211]` : 'text-muted hover:text-text'}`}>{label}</button>)}
                </div>
            )}
            {!single && <ul className="mt-2 space-y-1 text-sm">{priced.map(leg => <li key={leg.side + leg.kind + leg.strike} className="flex justify-between gap-3"><span><span className={leg.side === 'buy' ? 'text-success' : 'text-danger'}>{leg.side === 'buy' ? 'Buy' : 'Sell'}</span> {formatNumber(leg.strike, 0)} {NAMES[leg.kind]}</span><span className="tabular-nums text-muted">{leg.price ? `₹${formatNumber(leg.price)}` : 'No price'}</span></li>)}</ul>}
            <div className="mt-3 flex items-center justify-between gap-3">
                <span className="text-sm text-muted">Lots of {lot}</span>
                <Stepper value={lots} max={50} onChange={(next) => change({ lots: next })} />
            </div>
            {single && (
                <div className="mt-3 grid grid-cols-2 gap-3">
                    {[['Stop-loss ₹', stop, setStop], ['Target ₹', target, setTarget]].map(([label, value, set]) => <label key={label} className="text-xs text-muted">{label}<input type="number" inputMode="decimal" min="0" step="0.05" placeholder="None" value={value} onChange={(e) => set(e.target.value)} className="field mt-1 !py-2 text-sm" /></label>)}
                </div>
            )}
            {isReady && <div className="mt-4"><Payoff positions={positions} spot={spot} height={130} /></div>}
            <dl className="mt-4 space-y-1 border-t border-border pt-3 text-sm">
                {single && <div className="flex justify-between"><dt className="text-muted">Price for you</dt><dd className="tabular-nums">{priced[0].price ? `₹${formatNumber(priced[0].price)}` : '—'}</dd></div>}
                <div className="flex justify-between"><dt className="text-muted">{net === null || net >= 0 ? 'You pay' : 'You receive'}</dt><dd className="font-semibold tabular-nums">{net === null ? '—' : formatMoney(Math.abs(net))}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Charges and tax</dt><dd className="tabular-nums">{formatMoney(costs, 2)}</dd></div>
            </dl>
            {error && <div className="mt-3"><Alert>{error}.</Alert></div>}
            <button onClick={place} disabled={!canTrade || !isReady || busy} className={`button mt-4 w-full !py-3 text-white disabled:opacity-50 dark:text-[#0b1211] ${single?.side === 'sell' ? 'bg-danger' : 'bg-success'}`}>
                {busy ? 'One moment...' : single ? `${single.side === 'buy' ? 'Buy' : 'Sell'} ${lots} ${lots === 1 ? 'lot' : 'lots'}` : `Place ${legs.length} orders`}
            </button>
            {!canTrade && why && <p className="mt-2 text-center text-xs text-muted">{why}</p>}
        </section>
    );
};

const Price = ({ option, onClick, isChosen, align, isWorth }) => {
    const text = useRef(null);
    const before = useRef(option?.price);
    useEffect(() => {
        const [old, now] = [before.current, option?.price];
        before.current = now;
        if (!old || !now || old === now) return;
        text.current?.animate([{ color: `var(${now > old ? '--success' : '--danger'})` }, { color: 'var(--text)' }], 700);
    }, [option?.price]);
    return (
        <button onClick={onClick} disabled={!option?.price} aria-pressed={isChosen}
            className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 tabular-nums transition-colors disabled:opacity-40 ${align} ${isChosen ? 'bg-primary/20' : isWorth ? 'bg-accent/10 hover:bg-accent/20' : 'hover:bg-fill'}`}>
            <span ref={text} className="text-sm font-medium text-text">{option?.price ? formatNumber(option.price) : '—'}</span>
            <span className="text-xs text-muted">{option?.delta !== undefined && option?.delta !== null ? formatNumber(Math.abs(option.delta), 2) : ''}</span>
        </button>
    );
};

/** The options around the price. `rows` are [{ strike, CE: { price, delta }, PE }], in order of strike. */
const Chain = ({ rows, spot, expected, days, expiries, expiry, onExpiry, isReal, ticket, onPick }) => {
    const list = useRef(null);
    const middle = strikeNear(spot);
    const wasMiddle = useRef(null);
    useEffect(() => {
        const node = list.current?.querySelector('[data-middle="true"]');
        if (!node || wasMiddle.current === expiry) return;
        wasMiddle.current = expiry;
        list.current.scrollTop = node.offsetTop - list.current.clientHeight / 2 + 20;
    }, [rows, expiry]);
    const isChosen = (kind, strike) => ticket?.legs.some(leg => leg.kind === kind && leg.strike === strike) ?? false;
    const label = (date) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

    return (
        <section className="card overflow-hidden" aria-label="Options">
            <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-4 lg:px-5">
                <h2 className="font-display text-lg font-semibold">Options</h2>
                <select aria-label="Expiry" value={expiry} onChange={(e) => onExpiry(e.target.value)} className="cursor-pointer rounded-full border border-border bg-surface px-3 py-1.5 text-sm text-text">
                    {expiries.map(date => <option key={date} value={date}>Ends {label(date)}</option>)}
                </select>
            </div>
            <p className="px-4 pb-3 text-xs text-muted lg:px-5">{days < 1.01 ? 'They end today.' : `${formatNumber(days, 1)} trading days left.`} {expected && `Their prices expect a move of about ${formatNumber(expected, 0)} points either way.`}{isReal !== undefined && <span className="mt-1 block" data-testid="price-source">{isReal ? <span className="font-medium text-success">Real prices, as they were at the end of each candle</span> : 'Estimated prices'}</span>}</p>
            <div className="grid grid-cols-[1fr_4.5rem_1fr] border-y border-border bg-fill text-xs font-medium text-muted"><span className="px-3 py-1.5">Calls, delta</span><span className="py-1.5 text-center">Strike</span><span className="px-3 py-1.5 text-right">Delta, puts</span></div>
            <div ref={list} className="relative max-h-[330px] overflow-y-auto overscroll-contain" data-testid="chain">
                {rows.map(({ strike, CE, PE }) => (
                    <div key={strike} data-middle={strike === middle} className={`grid grid-cols-[1fr_4.5rem_1fr] items-stretch border-b border-border last:border-0 ${strike === middle ? 'relative ring-1 ring-inset ring-primary/50' : ''}`}>
                        <Price option={CE} onClick={() => onPick('CE', strike)} isChosen={isChosen('CE', strike)} isWorth={strike < spot} align="" />
                        <span className={`flex items-center justify-center text-sm tabular-nums ${strike === middle ? 'font-bold text-primary' : 'text-muted'}`}>{formatNumber(strike, 0)}</span>
                        <Price option={PE} onClick={() => onPick('PE', strike)} isChosen={isChosen('PE', strike)} isWorth={strike > spot} align="flex-row-reverse" />
                    </div>
                ))}
            </div>
        </section>
    );
};

/** Choosing options, ready-made trades, and the order itself */
const OptionPanel = ({ rows, spot, lot, days, expected, expiries, expiry, onExpiry, isReal, onPlace, canTrade, why }) => {
    const [ticket, setTicket] = useState(null);
    const prices = useMemo(() => new Map(rows.flatMap(({ strike, CE, PE }) => [[`CE${strike}`, CE?.price], [`PE${strike}`, PE?.price]])), [rows]);
    const priceOf = (kind, strike) => prices.get(kind + strike) ?? null;
    const pick = (kind, strike) => setTicket({ legs: [{ side: 'buy', kind, strike }], lots: ticket?.lots || 1 });
    const choose = ({ name, legs }) => {
        const middle = strikeNear(spot);
        const list = legs.map(([side, kind, steps]) => ({ side, kind, strike: middle + steps * STRIKE_STEP }));
        setTicket({ name: list.length > 1 ? name : null, legs: list, lots: ticket?.lots || 1 });
    };
    return (
        <div className="space-y-5">
            {ticket && <Ticket key={ticket.legs.map(leg => leg.kind + leg.strike).join()} ticket={ticket} setTicket={setTicket} priceOf={priceOf} spot={spot} lot={lot} expiry={expiry} onPlace={onPlace} canTrade={canTrade} why={why} />}
            {!ticket && <section className="card p-4 lg:p-5" aria-label="Ready-made trades">
                <h2 className="font-display text-lg font-semibold">What do you expect?</h2>
                <div className="mt-3 grid grid-cols-2 gap-2">
                    {STRATEGIES.map(strategy => <button key={strategy.id} onClick={() => choose(strategy)} className="rounded-xl border border-border px-3 py-2 text-left transition hover:border-primary/60 active:scale-[0.98]"><span className="block text-sm font-medium text-text">{strategy.view}</span><span className="block text-xs text-muted">{strategy.name}</span></button>)}
                </div>
            </section>}
            <Chain rows={rows} spot={spot} expected={expected} days={days} expiries={expiries} expiry={expiry} isReal={isReal} onExpiry={(date) => { setTicket(null); onExpiry(date); }} ticket={ticket} onPick={pick} />
        </div>
    );
};

export default OptionPanel;
