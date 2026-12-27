import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { forecastNext, STEP } from '../../../lib/candles.js';
import { LOT } from '../../../lib/options.js';
import MODEL from '../../../lib/models/candles.json';
import SignInLink from '../../components/SignInLink';
import Desk from '../../components/trade/Desk';
import { Badge, LoadError, Section, Skeleton } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useApi } from '../../hooks/useApi';
import { api } from '../../services/api';
import { formatDate, formatNumber, formatUpdated } from '../../utils/format';
import { finishCall, findExits, NEW_GAME } from '../../utils/replay';
import { toast } from '../../utils/toast';

const EXITS_KEY = 'liveExits';
const CALL_TIME = 100; // Seconds of a candle in which it can be called

const readExits = () => {
    try {
        return JSON.parse(localStorage.getItem(EXITS_KEY)) || {};
    } catch {
        return {};
    }
};

/** The time on the server, moving on between answers */
const useServerTime = (now) => {
    const [offset, setOffset] = useState(null);
    const [time, setTime] = useState(now);
    const [seen, setSeen] = useState(null);
    if (now && now !== seen) {
        setSeen(now);
        // eslint-disable-next-line react-hooks/purity -- the difference between two clocks
        setOffset(now - Date.now() / 1000);
    }
    useEffect(() => {
        if (offset === null) return;
        const timer = setInterval(() => setTime(Date.now() / 1000 + offset), 500);
        return () => clearInterval(timer);
    }, [offset]);
    return time;
};

const Record = () => {
    const { data } = useApi('/nifty/record', { refreshMs: 60 * 1000 });
    if (!data?.total) return <Section title="Its public record"><p className="px-4 pb-5 text-sm text-muted lg:px-6">While the market is open and someone uses FundX, every forecast is saved before its candle has formed, and counted here afterwards. The first ones appear on the next trading day.</p></Section>;
    const share = (part, all) => (all ? `${Math.round((part / all) * 100)}%` : '—');
    return (
        <Section title="Its public record" subtitle="Every forecast was saved before its candle had formed, and none is ever removed">
            <dl className="grid grid-cols-2 gap-4 px-4 pb-4 lg:px-6">
                <div><dt className="text-xs text-muted">Closed inside the range</dt><dd className="text-2xl font-semibold tabular-nums">{share(data.total.inRange, data.total.forecasts)}</dd><dd className="text-xs text-muted">of {data.total.forecasts}. It should be 80%.</dd></div>
                <div><dt className="text-xs text-muted">Direction right</dt><dd className="text-2xl font-semibold tabular-nums">{share(data.total.right, data.total.guesses)}</dd><dd className="text-xs text-muted">of {data.total.guesses}. Chance gives 50%.</dd></div>
            </dl>
            <ul className="max-h-60 divide-y divide-border overflow-y-auto border-t border-border text-sm">{data.days.map(day => <li key={day.date} className="flex justify-between gap-4 px-4 py-2 lg:px-6"><span>{formatDate(day.date)}</span><span className="tabular-nums text-muted">{share(day.inRange, day.forecasts)} in range, {share(day.right, day.guesses)} direction</span></li>)}</ul>
        </Section>
    );
};

/** The market as it is now, with the forecast and, for those who may, practice with play money */
const Live = () => {
    const { user } = useAuth();
    const { data: live, error, loading, reload } = useApi('/nifty/live', { refreshMs: 4000 });
    const [expiry, setExpiry] = useState(null);
    const chain = useApi(`/nifty/chain${expiry ? `?expiry=${expiry}` : ''}`, { refreshMs: live?.isOpen ? 9000 : 5 * 60 * 1000 });
    const paper = useApi(user ? '/paper' : null, { refreshMs: live?.isOpen ? 5000 : undefined });
    const { data, reload: reloadPaper } = paper;
    const [changed, setChanged] = useState(null); // The answer to the last order, until the next refresh
    const [exits, setExits] = useState(readExits);
    const [game, setGame] = useState(NEW_GAME);
    const [called, setCalled] = useState(null); // The forecast that belongs to the call
    const time = useServerTime(live?.now);
    const isClosing = useRef(false);
    const saveExits = (next) => {
        setExits(next);
        localStorage.setItem(EXITS_KEY, JSON.stringify(next));
    };

    const candles = live?.candles;
    const closed = useMemo(() => candles?.filter(([start]) => !live.isOpen || start + STEP <= live.now) || [], [candles, live?.isOpen, live?.now]);
    const forming = live?.isOpen ? candles.at(-1)[0] + STEP > live.now ? candles.at(-1) : null : null;
    const count = closed.length;
    const ranges = useMemo(() => {
        const found = new Map();
        if (!live?.sizes) return found;
        for (let i = 1; i <= count; i++) {
            const forecast = forecastNext(closed.slice(0, i), live.sizes, MODEL);
            if (forecast) found.set(forecast.time, forecast);
        }
        return found;
        // Only a new candle changes them
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [count, live?.date]);

    // A call is counted when its candle has closed
    if (called) {
        const candle = closed.find(([start]) => start === called.time);
        if (candle) {
            setGame(finishCall(game, called, candle));
            setCalled(null);
        }
    }

    const account = changed || data;
    const send = async (legs) => {
        try {
            const result = await api('/paper/orders', { method: 'POST', body: { legs } });
            setChanged(result);
            await new Promise(resolve => setTimeout(resolve, 300));
            paper.reload();
            setChanged(null);
            return null;
        } catch (err) {
            return err.message;
        }
    };
    const toLeg = (position) => ({ id: position.contract, expiry: position.expiry, side: position.units > 0 ? 'sell' : 'buy', lots: Math.abs(position.units) / (chain.data?.lot || LOT) });
    const close = async (positions) => {
        const problem = await send(positions.map(toLeg));
        toast(problem || (positions.length > 1 ? 'All closed' : 'Closed'));
    };
    const place = async (legs, lots, wanted) => {
        const rows = new Map(chain.data.strikes.map(row => [row.strike, row]));
        const problem = await send(legs.map(({ side, kind, strike }) => ({ id: rows.get(strike)?.[kind]?.id, expiry: chain.data.expiry, side, lots })));
        if (!problem && (wanted?.stop || wanted?.target)) saveExits({ ...exits, [`${chain.data.expiry}:${legs[0].strike}:${legs[0].kind}`]: wanted });
        return problem;
    };

    // Stop-losses and targets are kept by this page
    useEffect(() => {
        if (!data?.isOpen || isClosing.current) return;
        const reached = findExits(data.open, exits);
        if (!reached.length) return;
        isClosing.current = true;
        // Forgotten first, so that old prices can't close the same position twice
        saveExits(Object.fromEntries(Object.entries(exits).filter(([key]) => !reached.some(position => position.key === key))));
        const legs = reached.map(({ contract, expiry: ends, side, units }) => ({ id: contract, expiry: ends, side, lots: units / LOT }));
        api('/paper/orders', { method: 'POST', body: { legs } })
            .then(() => toast(`Closed at your ${reached[0].reason}`), err => toast(err.message))
            .finally(() => { isClosing.current = false; reloadPaper(); });
    }, [data, exits, reloadPaper]);

    if (!live) return error && !loading ? <section className="card"><LoadError error={error} onRetry={reload} /></section> : <div className="grid gap-5 xl:grid-cols-[1fr_380px]"><Skeleton className="h-[560px]" /><Skeleton className="h-[560px]" /></div>;

    const start = Math.floor(time / STEP) * STEP;
    const forecast = live.isOpen && live.forecast?.time === start ? live.forecast : null;
    const mayTrade = Boolean(paper.data);
    const why = !live.isOpen ? 'The market is closed. It opens at 9:15 am on trading days.' : !user ? 'Sign in to practise' : 'Live practice isn\'t open to your account. Try a past day.';
    const expected = chain.data?.days && chain.data.strikes.length ? (() => {
        const near = chain.data.strikes.reduce((best, row) => (Math.abs(row.strike - live.price) < Math.abs(best.strike - live.price) ? row : best));
        const volatility = near.CE?.volatility || near.PE?.volatility;
        return volatility ? live.price * (volatility / 100) * Math.sqrt(chain.data.days / 252) : null;
    })() : null;

    return (
            <Desk
                market={{
                    candles: closed, forming, forecast, ranges, today: candles[0][0], price: live.price, change: (live.price / live.previousClose - 1) * 100, vix: live.vix,
                    clock: live.isOpen ? new Date(time * 1000).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }) : formatDate(live.date), progress: live.isOpen ? (time - start) / STEP : 0
                }}
                options={chain.data && { rows: chain.data.strikes, lot: chain.data.lot, days: chain.data.days, expected, expiries: chain.data.expiries, expiry: chain.data.expiry, onExpiry: setExpiry }}
                trading={{
                    account: mayTrade ? account : null, orders: (account?.orders || []).map(order => ({ ...order, when: formatUpdated(order.createdAt) })), exits, marks: [], track: [],
                    onPlace: place, onClose: (position) => close([position]), onCloseAll: () => close(account.open), canTrade: live.isOpen && mayTrade, why
                }}
                game={{ state: game, canCall: Boolean(forecast) && time - start < CALL_TIME, onCall: (call) => { setGame({ ...game, call, last: null }); setCalled(forecast); } }}
                controls={<Badge tone={live.isOpen ? 'success' : 'plain'}>{live.isOpen ? <><span className="mr-1.5 inline-block h-2 w-2 animate-pulse rounded-full bg-success" />Live</> : 'Market closed'}</Badge>}
                notice={!live.isOpen && <p className="mx-4 mb-2 rounded-xl bg-primary/10 px-4 py-2.5 text-sm text-text lg:mx-5">This was the last session. The market is open from 9:15 am to 3:30 pm on trading days. Until then, practise on a past day.</p>}
                below={(
            <div className="grid items-start gap-5 md:grid-cols-2">
                <Record />
                <Section title="Live practice">
                    <div className="space-y-3 px-4 pb-5 text-sm leading-relaxed text-muted lg:px-6">
                        {mayTrade ? <><p>Orders use the last real price, a little worse for you, as in real life. Options that hardly trade are refused. Stop-losses and targets only work while this page is open.</p>
                            <button onClick={async () => { await api('/paper', { method: 'DELETE' }).then(() => toast('You have ₹5,00,000 again'), err => toast(err.message)); saveExits({}); paper.reload(); }} className="button-quiet"><RotateCcw className="h-4 w-4" /> Start again with ₹{formatNumber(500000, 0)}</button></>
                            : user ? <p>The chart, the forecast and option prices are live for everyone. Practising with play money at live prices isn&apos;t open to your account, because of rules on real-time prices. Past days work the same way and are open to all.</p>
                                : <p><SignInLink className="link">Sign in</SignInLink> to practise with play money. Past days need no account.</p>}
                    </div>
                </Section>
            </div>
                )} />
    );
};

export default Live;
