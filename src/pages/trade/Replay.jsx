import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { CircleAlert, CircleCheck, Dices, ExternalLink, Pause, Play, SkipForward } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { strikeNear } from '../../../lib/desk.js';
import { daysLeft, LOT, STRIKE_STEP } from '../../../lib/options.js';
import MODEL from '../../../lib/models/candles.json';
import Desk from '../../components/trade/Desk';
import FamousDays from '../../components/trade/FamousDays';
import { LoadError, Modal, Skeleton } from '../../components/ui';
import { FAMOUS_DAYS } from '../../data/famous-days.js';
import { useApi } from '../../hooks/useApi';
import { formatDate, formatGain, formatMoney, formatNumber } from '../../utils/format';
import { ENOUGH, reviewDay } from '../../utils/coach';
import { advance, candleAt, closePositions, describeSession, hasRealPrices, isHalted, placeOrders, quote, readMoment, readMoney, startReplay, TICKS, unitsOf } from '../../utils/replay';

const SPEEDS = [['1x', 700], ['3x', 230], ['10x', 70], ['30x', 24]]; // Milliseconds for each of the 12 steps
const STRIKES = 12; // On each side

const clockOf = (time) => new Date(time * 1000).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

const reduce = (state, action) => (typeof action === 'function' ? action(state) : action);

const Stat = ({ label, value, tone = 'text-text' }) => <div><p className="text-xs text-muted">{label}</p><p className={`text-lg font-semibold tabular-nums ${tone}`}>{value}</p></div>;

/** How the day went, and how all days so far went */
const Report = ({ day, famous, state, record, sessions, onAgain, onNext, onClose }) => {
    const money = readMoney(day, state);
    const [open, close] = [day.candles[0][1], day.candles.at(-1)[4]];
    const won = sessions.filter(session => session.gain > 0).length;
    const total = sessions.reduce((sum, session) => sum + session.gain, 0);
    const trades = state.orders.length;
    const { you, model } = state.game;
    const remarks = record ? reviewDay(record) : [];
    const counted = sessions.reduce((sum, session) => sum + (session.trades?.length || 0), 0);
    return (
        <Modal title={`That was ${formatDate(day.date)}`} onClose={onClose}>
            <p className={`text-center font-display text-5xl font-semibold tabular-nums ${money.gain > 0 ? 'text-success' : money.gain < 0 ? 'text-danger' : 'text-text'}`}>{formatGain(money.gain)}</p>
            <p className="mt-1 text-center text-sm text-muted">{trades ? `${trades} orders, ${formatMoney(money.charges)} in charges and tax` : 'You only watched, which costs nothing'}</p>
            {famous && (
                <div className="mt-5 rounded-2xl border border-border p-4" data-testid="story">
                    <h3 className="font-display text-base font-semibold">What happened</h3>
                    <p className="mt-1 text-sm leading-relaxed text-muted">{famous.after}</p>
                    <a href={famous.source[1]} target="_blank" rel="noreferrer" className="link mt-2 inline-flex items-center gap-1 text-sm">Read more at {famous.source[0]} <ExternalLink className="h-3.5 w-3.5" /></a>
                </div>
            )}
            {remarks.length > 0 && (
                <div className="mt-5" data-testid="remarks">
                    <ul className="space-y-2">{remarks.map(({ isGood, text }) => <li key={text} className="flex gap-2.5 text-sm leading-relaxed text-text">{isGood ? <CircleCheck className="mt-0.5 h-4 w-4 flex-shrink-0 text-success" /> : <CircleAlert className="mt-0.5 h-4 w-4 flex-shrink-0 text-warning" />}<span>{text}</span></li>)}</ul>
                    <Link to="/trade?mode=coach" className="link mt-3 inline-block text-sm">{counted >= ENOUGH ? 'See what your coach says' : `${counted} of ${ENOUGH} trades until your coach can help`}</Link>
                </div>
            )}
            <div className="mt-5 grid grid-cols-2 gap-4 rounded-2xl bg-fill p-4">
                <Stat label="NIFTY, from opening to close" value={`${close >= open ? '+' : '−'}${formatNumber(Math.abs(close - open), 0)} points`} tone={close >= open ? 'text-success' : 'text-danger'} />
                <Stat label="Your calls" value={you.total ? `${you.right} of ${you.total}` : 'None'} />
                <Stat label="The model, same candles" value={model.total ? `${model.right} of ${model.total}` : 'None'} />
                <Stat label="Without charges" value={formatGain(money.gain + money.charges)} />
            </div>
            {sessions.length > 1 && <p className="mt-4 text-sm leading-relaxed text-muted">Your {sessions.length} days with trades so far: {won} ended with a gain, and together they made <strong className={total >= 0 ? 'text-success' : 'text-danger'}>{formatGain(total)}</strong>. {sessions.length < 20 ? 'Try at least 20 before you believe it.' : total > 0 ? 'Good. Remember that real prices jump, and real money feels different.' : 'That is what happens to about 9 in 10 people who trade these with real money.'}</p>}
            <div className="mt-6 flex gap-3"><button onClick={onNext} className="button-main flex-1"><Dices className="h-4 w-4" /> {famous ? 'Next famous day' : 'Another day'}</button><button onClick={onAgain} className="button-quiet flex-1">Same day again</button></div>
        </Modal>
    );
};

const Session = ({ day, famous, isMystery, sessions, onNext, onFinish }) => {
    const [state, dispatch] = useReducer(reduce, null, startReplay);
    const [playing, setPlaying] = useState(false);
    const [speed, setSpeed] = useState(1);
    const [expiry, setExpiry] = useState(day.expiries[0]);
    const [showReport, setShowReport] = useState(true);
    const isTrading = useMemo(() => (dates => date => dates.has(date))(new Set(day.calendar)), [day]);

    useEffect(() => {
        if (!playing || state.isDone) return;
        const timer = setInterval(() => dispatch(current => advance(day, current, MODEL)), SPEEDS[speed][1]);
        return () => clearInterval(timer);
    }, [playing, speed, day, state.isDone]);

    // A day with trades is kept once, when it ends
    const record = useMemo(() => (state.isDone && state.orders.length ? describeSession(day, state) : null), [day, state]);
    const kept = useRef(null);
    useEffect(() => {
        if (!record || kept.current === state.orders) return;
        kept.current = state.orders;
        onFinish(record);
    }, [record, state.orders, onFinish]);

    const nextCandle = useCallback(() => dispatch(current => {
        let next = current;
        do next = advance(day, next, MODEL); while (!next.isDone && next.tick !== 0);
        return next;
    }), [day]);
    useEffect(() => {
        const onKey = (event) => {
            if (event.target.closest?.('input, select, textarea, [role="dialog"]') || event.ctrlKey || event.metaKey) return;
            if (event.key === ' ') setPlaying(current => !current);
            else if (event.key === 'ArrowRight') nextCandle();
            else return;
            event.preventDefault();
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [nextCandle]);

    const moment = readMoment(day, state);
    const { time, spot, vix } = moment;
    const today = day.candles[0][0];
    const closed = useMemo(() => [...day.previous, ...day.candles.slice(0, state.index)], [day, state.index]);
    const forming = state.index < day.candles.length ? candleAt(day.candles[state.index], state.tick) : null;
    const money = readMoney(day, state);
    const middle = strikeNear(spot);
    const rows = useMemo(() => Array.from({ length: STRIKES * 2 + 1 }, (_, i) => {
        const strike = middle + (i - STRIKES) * STRIKE_STEP;
        return { strike, CE: quote(day, state, { kind: 'CE', strike, expiry }), PE: quote(day, state, { kind: 'PE', strike, expiry }) };
    }), [day, state, middle, expiry]);
    const days = daysLeft(time, expiry, isTrading);
    const expected = spot * rows[STRIKES].CE.volatility * Math.sqrt(days / 252);

    const run = (change) => {
        const next = change(state);
        if (next.error) return next.error;
        dispatch(next);
        return null;
    };
    const place = async (legs, lots, exits) => run(current => placeOrders(day, current, legs.map(leg => ({ ...leg, expiry, units: unitsOf(lots) })), exits));
    const halted = !state.isDone && isHalted(day, state);
    const isStarted = state.index > 0 || state.tick > 0;

    return (
        <>
            <Desk
                market={{ candles: closed, forming, forecast: state.forecast, ranges: state.ranges, today, price: spot, change: (spot / day.previous.at(-1)[4] - 1) * 100, vix, clock: clockOf(time), progress: state.tick / TICKS }}
                options={{ rows, lot: LOT, days, expected, expiries: day.expiries, expiry, onExpiry: setExpiry, isReal: hasRealPrices(day, expiry) }}
                trading={{
                    account: money, exits: state.exits, marks: state.marks, track: state.track, canTrade: !state.isDone && !halted, why: halted ? 'Trading is stopped for everyone' : 'This day is over',
                    orders: state.orders.map((order, i) => ({ ...order, id: i, when: clockOf(order.time) })).reverse(), onPlace: place,
                    onClose: (position) => run(current => closePositions(day, current, [position])), onCloseAll: () => run(current => closePositions(day, current, readMoney(day, current).open))
                }}
                game={{ state: state.game, canCall: !state.isDone && !halted && Boolean(state.forecast) && state.tick <= TICKS / 3, onCall: (call) => dispatch(current => ({ ...current, game: { ...current.game, call, last: null } })) }}
                notice={halted ? <p role="status" className="mx-4 mb-2 rounded-xl bg-danger/10 px-4 py-2.5 text-sm font-medium text-danger lg:mx-5">After a fall of 10%, trading is stopped for everyone.</p> : !isStarted && famous ? (
                    <div className="mx-4 mb-3 rounded-2xl bg-primary/10 p-4 lg:mx-5" data-testid="briefing">
                        <p className="text-xs text-muted">{formatDate(day.date)}, 9:14 am. {famous.kind}</p>
                        <h2 className="mt-0.5 font-display text-xl font-semibold">{famous.title}</h2>
                        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-text">{famous.before}</p>
                    </div>
                ) : !isStarted && <p className="mx-4 mb-2 rounded-xl bg-primary/10 px-4 py-2.5 text-sm text-text lg:mx-5">{isMystery ? 'A real day from the past year. You see its date at the end.' : `${formatDate(day.date)}, as it really was.`} Press play, call the candles, and trade if you like.</p>}
                controls={(
                    <div className="flex items-center gap-2">
                        <button onClick={() => setPlaying(!playing)} disabled={state.isDone} className="button-main !px-4 !py-2">{playing ? <><Pause className="h-4 w-4" /> Pause</> : <><Play className="h-4 w-4" /> Play</>}</button>
                        <button onClick={nextCandle} disabled={state.isDone} aria-label="Next candle" title="Next candle" className="icon-button border border-border"><SkipForward className="h-4 w-4" /></button>
                        <div className="flex rounded-full bg-fill p-1" role="group" aria-label="Speed">{SPEEDS.map(([label], i) => <button key={label} onClick={() => setSpeed(i)} aria-pressed={speed === i} className={`rounded-full px-2.5 py-1 text-xs font-medium ${speed === i ? 'bg-surface text-text shadow-sm' : 'text-muted'}`}>{label}</button>)}</div>
                    </div>
                )} />
            {state.isDone && showReport && <Report day={day} famous={famous} state={state} record={record} sessions={sessions} onNext={onNext} onClose={() => setShowReport(false)}
                onAgain={() => { dispatch(startReplay()); setPlaying(false); setShowReport(true); }} />}
            {state.isDone && !showReport && <div className="mt-5 text-center"><button onClick={() => setShowReport(true)} className="button-quiet">Show how it went</button></div>}
        </>
    );
};

const pickFrom = (dates, not) => {
    const others = dates.filter(date => date !== not);
    return others[Math.floor(Math.random() * others.length)] || not;
};

/** Where a famous day is, once its candles have been loaded */
const useFamousDay = (date) => {
    const [loaded, setLoaded] = useState(null);
    useEffect(() => {
        if (!date || loaded) return;
        let isOn = true;
        import('../../data/famous-candles.json').then(module => isOn && setLoaded({ days: module.default.days }), () => isOn && setLoaded({ error: 'This day could not be loaded. Check your connection.' }));
        return () => { isOn = false; };
    }, [date, loaded]);
    return { day: date ? loaded?.days?.[date] : null, error: loaded?.error, reload: () => setLoaded(null) };
};

/** Living through a past day again, candle by candle */
const Replay = ({ history }) => {
    const list = useApi('/nifty/days');
    const [params, setParams] = useSearchParams();
    const [choice, setChoice] = useState(null); // { date, isMystery, round }
    const [followed, setFollowed] = useState(null); // The day of the last link
    const { sessions: played, add } = history;
    const famous = FAMOUS_DAYS.find(({ date }) => date === params.get('day')) || null;
    const dates = list.data?.dates;
    const linked = !famous && dates?.includes(params.get('day')) ? params.get('day') : null;
    if (linked !== followed) { // Once for each link, as the address changes a moment later than the choice
        setFollowed(linked);
        if (linked) setChoice({ date: linked, isMystery: false, round: (choice?.round || 0) + 1 });
    } else if (dates && !choice && !famous) setChoice({ date: pickFrom(dates), isMystery: true, round: 0 });
    const other = useApi(choice && !famous ? `/nifty/day/${choice.date}` : null);
    const own = useFamousDay(famous?.date);
    const { day, error, loading, reload } = famous ? { ...own, loading: false } : { day: other.data, ...other };

    const choose = (next) => {
        setParams({}, { replace: true });
        setChoice({ ...next, round: (choice?.round || 0) + 1 });
    };
    const next = (from = dates) => choose({ date: pickFrom(from, choice?.date), isMystery: true });
    const nextFamous = () => {
        const start = FAMOUS_DAYS.indexOf(famous);
        const order = [...FAMOUS_DAYS.slice(start + 1), ...FAMOUS_DAYS.slice(0, start)];
        setParams({ day: (order.find(({ date }) => !played.some(session => session.date === date)) || order[0]).date }, { replace: true });
    };

    return (
        <div className="space-y-5">
            <FamousDays chosen={famous?.date} played={played} onChoose={(date) => setParams({ day: date })} />
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="max-w-2xl text-sm text-muted">{famous ? '₹5,00,000 of play money, real NIFTY candles, and today\'s lots and charges. We don\'t have the option prices of these days, so they are rough estimates. Real ones may have jumped much more.'
                    : '₹5,00,000 of play money and real NIFTY candles. Option prices are real on days since the end of 2026. Before that they are worked out from the index and the VIX, typically about 5% off, and 10% or more on some days.'}</p>
                <div className="flex flex-wrap items-center gap-2">
                    <button onClick={() => next()} disabled={!dates} className="button-quiet"><Dices className="h-4 w-4" /> Surprise me</button>
                    {list.data?.real?.length > 0 && <button onClick={() => next(list.data.real)} className="button-quiet">Real option prices</button>}
                    {dates && <input type="date" aria-label="Choose a day" min={dates[0]} max={dates.at(-1)} value={famous || choice?.isMystery ? '' : choice?.date || ''} onChange={(e) => {
                        // Weekends and holidays go to the trading day before
                        const date = dates.findLast(item => item <= e.target.value);
                        if (e.target.value && date) choose({ date, isMystery: false });
                    }} className="field !w-auto !rounded-full !py-2 text-sm" />}
                </div>
            </div>
            {day ? <Session key={famous ? famous.date : `${choice.date}:${choice.round}`} day={day} famous={famous} isMystery={!famous && choice.isMystery} onNext={famous ? nextFamous : () => next()} sessions={played} onFinish={add} />
                : (error || (!dates && list.error)) && !loading && !list.loading ? <section className="card"><LoadError error={error || list.error} onRetry={error ? reload : list.reload} /></section>
                    : <div className="grid gap-5 xl:grid-cols-[1fr_380px]"><Skeleton className="h-[560px]" /><Skeleton className="h-[560px]" /></div>}
        </div>
    );
};

export default Replay;
