import { useMemo, useState } from 'react';
import { ChevronRight, CircleAlert, CircleCheck, Dumbbell, Target } from 'lucide-react';
import { Link } from 'react-router-dom';
import SignInLink from '../../components/SignInLink';
import { EmptyState, Modal, Section, Skeleton } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { FAMOUS_DAYS } from '../../data/famous-days.js';
import { useSize } from '../../hooks/useSize';
import { ENOUGH, findHabits, nameTrade, PLENTY, summarize } from '../../utils/coach';
import { formatDate, formatGain, formatMoney } from '../../utils/format';
import { toast } from '../../utils/toast';

const tone = (value) => (value > 0 ? 'text-success' : value < 0 ? 'text-danger' : 'text-text');
const TITLES = new Map(FAMOUS_DAYS.map(({ date, title }) => [date, title]));
const SHOWN = 30;
const HEIGHT = 150;

/** One bar for each practice day, up for a gain and down for a loss */
const Days = ({ sessions }) => {
    const [ref, width] = useSize();
    const shown = sessions.slice(-SHOWN);
    const [top, bottom] = [Math.max(0, ...shown.map(({ gain }) => gain)), Math.min(0, ...shown.map(({ gain }) => gain))];
    const scale = (HEIGHT - 16) / (top - bottom || 1);
    const zero = 8 + top * scale;
    const slot = Math.min(48, width / Math.max(shown.length, 1));
    return (
        <div ref={ref} style={{ height: HEIGHT }}>
            {width > 0 && (
                <svg width={width} height={HEIGHT} role="img" aria-label="Result of each practice day">
                    {shown.map(({ id, date, gain }, i) => (
                        <rect key={id} x={i * slot + slot * 0.15} width={slot * 0.7} y={gain >= 0 ? zero - gain * scale : zero} height={Math.max(2, Math.abs(gain) * scale)} rx={Math.min(3, slot / 6)} fill={gain >= 0 ? 'var(--success)' : 'var(--danger)'}>
                            <title>{`${formatDate(date)}: ${formatGain(gain)}`}</title>
                        </rect>
                    ))}
                    <line x1="0" x2={width} y1={zero} y2={zero} stroke="var(--muted)" strokeOpacity="0.5" />
                </svg>
            )}
        </div>
    );
};

const Figure = ({ label, children, note, color = 'text-text' }) => (
    <div><p className="text-xs text-muted">{label}</p><p className={`mt-0.5 font-display text-2xl font-semibold tabular-nums ${color}`}>{children}</p>{note && <p className="text-xs text-muted">{note}</p>}</div>
);

const Habit = ({ isGood, title, text }) => (
    <li className="flex gap-3.5 px-4 py-4 lg:px-6">
        {isGood ? <CircleCheck className="mt-0.5 h-5 w-5 flex-shrink-0 text-success" aria-label="Good" /> : <CircleAlert className="mt-0.5 h-5 w-5 flex-shrink-0 text-warning" aria-label="To work on" />}
        <div><h3 className="font-medium text-text">{title}</h3><p className="mt-0.5 text-sm leading-relaxed text-muted">{text}</p></div>
    </li>
);

/** What someone's practice days say about how they trade */
const Coach = ({ history }) => {
    const { user } = useAuth();
    const { sessions, clear, isSaved, isLoading } = history;
    const [isAsking, setIsAsking] = useState(false);
    const habits = useMemo(() => findHabits(sessions), [sessions]);
    const numbers = useMemo(() => summarize(sessions), [sessions]);
    const first = habits.find(habit => !habit.isGood);
    const others = habits.filter(habit => habit !== first);

    if (isLoading) return <Skeleton className="h-96" />;
    const where = user ? (isSaved ? 'Saved with your account, on all your devices.' : 'Only in this browser for now. We save it with your account as soon as we can.')
        : <>Only in this browser. <SignInLink className="link">Sign in</SignInLink> to keep it and see it on all your devices.</>;
    if (!sessions.length) {
        return (
            <section className="card"><EmptyState icon={Dumbbell} title="Your coach is waiting for you" action={<Link to="/trade" className="button-main">Practise on a past day</Link>}>
                Trade on a few past days. Then you see here what costs you money and what you do well, from your own trades.
            </EmptyState></section>
        );
    }

    return (
        <div className="space-y-6">
            {numbers.trades < ENOUGH ? (
                <section className="card p-6 lg:p-8">
                    <h2 className="font-display text-2xl font-semibold">{ENOUGH - numbers.trades} more {ENOUGH - numbers.trades === 1 ? 'trade' : 'trades'}, and your coach can begin</h2>
                    <p className="mt-2 text-sm text-muted">Habits only show after some trades.</p>
                    <div className="mt-4 h-2 max-w-md rounded-full bg-fill"><div className="h-full rounded-full bg-primary" style={{ width: `${(numbers.trades / ENOUGH) * 100}%` }} /></div>
                </section>
            ) : (
                <section className="rounded-2xl bg-ink p-6 text-on-ink lg:p-8" data-testid="advice">
                    <p className="flex items-center gap-2 text-sm opacity-75"><Target className="h-4 w-4" /> One thing to work on</p>
                    <h2 className="mt-2 max-w-2xl font-display text-3xl font-semibold leading-tight">{first ? first.title : 'Nothing stands out. Keep going.'}</h2>
                    <p className="mt-3 max-w-2xl text-sm leading-relaxed opacity-80">{first ? first.text : 'None of the usual costly habits show in your trades so far.'}</p>
                    {numbers.trades < PLENTY && <p className="mt-4 max-w-2xl border-t border-on-ink/20 pt-3 text-xs leading-relaxed opacity-70">That is from {numbers.trades} trades. Below {PLENTY}, luck still decides a lot, so see it as a first hint.</p>}
                </section>
            )}

            <section className="card p-4 lg:p-6" aria-label="Your numbers">
                <div className="grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-5">
                    <Figure label="Result of all days" color={tone(numbers.gain)} note={`${numbers.days} ${numbers.days === 1 ? 'day' : 'days'}, after charges`}>{formatGain(numbers.gain)}</Figure>
                    <Figure label="Trades that won" note={`${numbers.wins} of ${numbers.trades}`}>{numbers.right === null ? '—' : `${Math.round(numbers.right)}%`}</Figure>
                    <Figure label="Average win" color={numbers.wins ? 'text-success' : undefined}>{numbers.wins ? formatMoney(numbers.averageWin) : '—'}</Figure>
                    <Figure label="Average loss" color={numbers.losses ? 'text-danger' : undefined}>{numbers.losses ? formatMoney(numbers.averageLoss) : '—'}</Figure>
                    <Figure label="Charges and tax" note={numbers.calls.total ? `Candle calls: ${numbers.calls.right} of ${numbers.calls.total} right` : null}>{formatMoney(numbers.charges)}</Figure>
                </div>
                <div className="mt-6"><Days sessions={sessions} /><p className="mt-1 text-xs text-muted">{sessions.length > SHOWN ? `Your last ${SHOWN} practice days, the newest on the right` : 'Each bar is one practice day, the newest on the right'}</p></div>
            </section>

            {others.length > 0 && <Section title="What else shows"><ul className="divide-y divide-border border-t border-border">{others.map(habit => <Habit key={habit.id} {...habit} />)}</ul></Section>}

            <Section title="Your practice days" subtitle={where}>
                <ul className="max-h-[26rem] divide-y divide-border overflow-y-auto border-t border-border" data-testid="history">
                    {[...sessions].reverse().map(({ id, date, gain, trades = [], orders }) => {
                        const best = trades.length ? trades.reduce((top, trade) => (Math.abs(trade.gain) > Math.abs(top.gain) ? trade : top)) : null;
                        return (
                            <li key={id}><Link to={`/trade?day=${date}`} className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-fill lg:px-6">
                                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{formatDate(date)}{TITLES.has(date) && <span className="text-muted">, {TITLES.get(date)}</span>}</span>
                                    <span className="block text-xs text-muted">{best ? `${trades.length} ${trades.length === 1 ? 'trade' : 'trades'}. Most mattered: ${nameTrade(best)}, ${formatGain(best.gain)}` : `${orders} orders`}</span></span>
                                <span className={`font-semibold tabular-nums ${tone(gain)}`}>{formatGain(gain)}</span><ChevronRight className="h-4 w-4 flex-shrink-0 text-muted" />
                            </Link></li>
                        );
                    })}
                </ul>
                <div className="border-t border-border px-4 py-3 lg:px-6"><button onClick={() => setIsAsking(true)} className="text-sm text-muted underline-offset-4 hover:text-danger hover:underline">Delete my practice history</button></div>
            </Section>
            {isAsking && (
                <Modal title="Delete your practice history?" onClose={() => setIsAsking(false)}>
                    <p className="text-sm leading-relaxed text-muted">All {sessions.length} practice days and their trades will be gone{user ? ', on all your devices' : ''}. This can&apos;t be undone.</p>
                    <div className="mt-6 flex gap-3">
                        <button onClick={async () => { setIsAsking(false); await clear().then(() => toast('Your practice history is deleted'), error => toast(error.message)); }} className="button flex-1 bg-danger text-white dark:text-[#0b1211]">Delete all</button>
                        <button onClick={() => setIsAsking(false)} className="button-quiet flex-1">Keep it</button>
                    </div>
                </Modal>
            )}
        </div>
    );
};

export default Coach;
