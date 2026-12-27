import { ArrowDown, ArrowUp, Flame } from 'lucide-react';
import MODEL from '../../../lib/models/candles.json';
import { formatNumber } from '../../utils/format';

const { sure: SURE } = MODEL.lean; // It is this far from 50% for one candle in ten
const RIGHT = Math.round(MODEL.evidence.direction['in the app'].right_when_sure);

/** The forecast of the candle that is forming, in words and numbers. `progress` goes from 0 to 1. */
export const ForecastBar = ({ forecast, progress, price }) => {
    if (!forecast) return <p className="px-4 py-3 text-sm text-muted lg:px-5">No forecast right now. It needs an open market and at least one finished candle.</p>;
    const { points, closeLow, closeHigh, chance } = forecast;
    const place = Math.max(0, Math.min(1, (price - forecast.lowest) / (forecast.highest - forecast.lowest)));
    const at = (value) => `${((value - forecast.lowest) / (forecast.highest - forecast.lowest)) * 100}%`;
    return (
        <div className="border-t border-border">
            <div className="h-1 bg-fill"><div className="h-full bg-primary transition-[width] duration-300 ease-linear" style={{ width: `${progress * 100}%` }} /></div>
            <div className="grid items-center gap-x-6 gap-y-3 px-4 py-3 sm:grid-cols-[auto_1fr_auto] lg:px-5" data-testid="forecast">
                <p><span className="block text-xs text-muted">This candle should be about</span><span className="text-xl font-semibold tabular-nums text-text">{formatNumber(points, 0)} points tall</span></p>
                <div className="min-w-0">
                    <div className="relative h-2.5 rounded-full bg-fill">
                        <span className="absolute inset-y-0 rounded-full bg-primary/30" style={{ left: at(closeLow), right: `calc(100% - ${at(closeHigh)})` }} />
                        <span className="absolute top-1/2 h-4 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-text transition-[left] duration-200" style={{ left: `${place * 100}%` }} />
                    </div>
                    <p className="mt-1.5 flex justify-between gap-2 text-xs tabular-nums text-muted"><span>{formatNumber(closeLow, 0)}</span><span className="text-center">8 of 10 close in here</span><span>{formatNumber(closeHigh, 0)}</span></p>
                </div>
                <p className="sm:text-right"><span className="block text-xs text-muted">Up or down?</span>
                    <span className="text-sm font-medium text-text">{chance === null ? 'Too early to say' : Math.abs(chance - 0.5) < SURE ? 'A coin toss' : `Leans ${chance > 0.5 ? 'up' : 'down'}`}{chance !== null && <span className="text-muted"> ({Math.round(chance * 100)}% up)</span>}</span>
                    {chance !== null && Math.abs(chance - 0.5) >= SURE && <span className="block text-xs text-muted">When this sure, right {RIGHT} of 100 times</span>}</p>
            </div>
        </div>
    );
};

const Score = ({ name, right, total, tone }) => (
    <div className="flex-1">
        <p className="text-xs text-muted">{name}</p>
        <p className="text-2xl font-semibold tabular-nums text-text">{total ? Math.round((right / total) * 100) : 0}%</p>
        <p className="text-xs text-muted">{right} of {total}</p>
        <div className="mt-1.5 h-1.5 rounded-full bg-fill"><div className={`h-full rounded-full transition-[width] duration-500 ${tone}`} style={{ width: `${total ? (right / total) * 100 : 0}%` }} /></div>
    </div>
);

/** A small game: call the next candle, and see who is right more often */
export const BeatModel = ({ game, canCall, onCall }) => {
    const { call, last, you, model, streak } = game;
    return (
        <section className="card p-4 lg:p-5" aria-label="Beat the model">
            <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-lg font-semibold">Beat the model</h2>
                {streak > 1 && <span className="pop-in flex items-center gap-1 rounded-full bg-accent/25 px-2.5 py-1 text-xs font-semibold text-text"><Flame className="h-3.5 w-3.5 text-warning" /> {streak} in a row</span>}
            </div>
            <p className="mt-0.5 min-h-[1.25rem] text-sm text-muted">{call ? `You said ${call}. Waiting for the close...` : last ? <span className={last.isRight ? 'text-success' : 'text-danger'}>{last.isRight ? 'Right' : 'Wrong'}, it closed {last.wentUp ? 'higher' : 'lower'}. {canCall ? 'And the next one?' : ''}</span> : 'Will this candle close higher or lower than the last?'}</p>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
                {[['up', 'Higher', ArrowUp, 'text-success', 'border-success bg-success/10'], ['down', 'Lower', ArrowDown, 'text-danger', 'border-danger bg-danger/10']].map(([value, label, Icon, color, chosen]) => (
                    <button key={value} onClick={() => onCall(value)} disabled={!canCall || Boolean(call)} className={`flex items-center justify-center gap-2 rounded-2xl border-2 py-3 text-sm font-semibold transition active:scale-95 disabled:cursor-default ${call === value ? chosen : 'border-border hover:border-muted/60 disabled:opacity-45 disabled:hover:border-border'}`}>
                        <Icon className={`h-4 w-4 ${color}`} /> {label}
                    </button>
                ))}
            </div>
            <div className="mt-4 flex gap-5"><Score name="You" {...you} tone="bg-primary" /><Score name="Model" {...model} tone="bg-muted" /></div>
            {you.total >= 10 && <p className="mt-3 text-xs leading-relaxed text-muted">{Math.abs(you.right / you.total - 0.5) < 0.12 ? 'About half right, like almost everyone. That is why the direction of one candle can\'t be traded.' : you.right > you.total / 2 ? 'Good run! With so few calls, luck does most of it. See if it lasts for a hundred.' : 'An unlucky run. Doing the opposite wouldn\'t have been a plan either.'}</p>}
        </section>
    );
};
