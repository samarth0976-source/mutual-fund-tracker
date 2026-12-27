import MODEL from '../../../lib/models/candles.json';
import { Section } from '../../components/ui';
import { formatDate, formatNumber } from '../../utils/format';

const { evidence, splits, days, candles, from, to } = MODEL;
const YEARS = (new Date(to) - new Date(from)) / (365.25 * 24 * 60 * 60 * 1000);
const BLOCK = YEARS >= 8 ? 'years' : 'weeks';

const METHODS = [
    ['neural network', 'Neural network'], ['boosted trees', 'Boosted trees'], ['logistic regression', 'Logistic regression'],
    ['the opposite of last time', 'Opposite of the last candle'], ['the same as last time', 'Same as the last candle'], ['always up', 'Always "up"']
];
const [LOW, HIGH] = [46, 58];
const at = (value) => `${((value - LOW) / (HIGH - LOW)) * 100}%`;

/** How often each method was right about the direction, with its best and worst try, around 50% */
const Direction = () => (
    <div className="space-y-3">
        {METHODS.map(([key, label]) => {
            const { right, worst, best } = evidence.direction[key];
            return (
                <div key={key} className="grid grid-cols-[minmax(7rem,12rem)_1fr_3.5rem] items-center gap-3 text-sm">
                    <span className="text-muted">{label}</span>
                    <span className="relative h-6 rounded bg-fill">
                        <span className="absolute inset-y-0 w-px bg-text/50" style={{ left: at(50) }} />
                        <span className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-primary/35" style={{ left: at(worst), right: `calc(100% - ${at(best)})` }} />
                        <span className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary" style={{ left: at(right) }} />
                    </span>
                    <span className="text-right font-semibold tabular-nums">{formatNumber(right, 1)}%</span>
                </div>
            );
        })}
        <div className="grid grid-cols-[minmax(7rem,12rem)_1fr_3.5rem] gap-3 text-xs text-muted"><span /><span className="relative h-4"><span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: at(50) }}>50%, a coin</span></span><span /></div>
    </div>
);

const Big = ({ value, children }) => <div><p className="font-display text-4xl font-semibold tabular-nums">{value}</p><p className="mt-1 text-sm leading-relaxed text-muted">{children}</p></div>;

/** What was tried, and what came out */
const Evidence = () => {
    const best = Math.max(...METHODS.slice(0, 3).map(([key]) => evidence.direction[key].right));
    const sure = Math.max(...METHODS.slice(0, 3).map(([key]) => evidence.direction[key].right_when_sure));
    const costs = Math.max(...METHODS.slice(0, 3).map(([key]) => evidence.direction[key].after_costs_when_sure));
    const { size } = evidence;
    return (
        <div className="space-y-6">
            <div className="grid gap-5 md:grid-cols-2">
                <section className="card p-6 lg:p-8"><p className="text-sm text-muted">Up or down?</p><h2 className="mt-1 font-display text-3xl font-semibold leading-tight">No. Nobody should tell you otherwise.</h2>
                    <p className="mt-3 text-sm leading-relaxed text-muted">The best model was right {formatNumber(best, 1)}% of the time, on candles it had never seen. A coin gets 50%. Even when it was surest, it was right {formatNumber(sure, 1)}% of the time, and lost {formatNumber(Math.abs(costs), 1)} points a trade after costs.</p></section>
                <section className="card p-6 lg:p-8"><p className="text-sm text-muted">How big?</p><h2 className="mt-1 font-display text-3xl font-semibold leading-tight">Yes, surprisingly well.</h2>
                    <p className="mt-3 text-sm leading-relaxed text-muted">It explains {formatNumber(size.explained, 0)}% of the differences in size, and of the ranges it drew for eight closes out of ten, {formatNumber(size.close_in_band, 1)}% held. In options, how far the price moves is half of the game.</p></section>
            </div>
            <Section title="Guessing the direction" subtitle={`Each dot is the average of ${splits} tries, and each bar runs from the worst to the best one`}><div className="px-4 pb-6 lg:px-6"><Direction /></div></Section>
            <Section title="Guessing the size" subtitle="On candles that it had never seen">
                <div className="grid gap-6 px-4 pb-6 sm:grid-cols-3 lg:gap-10 lg:px-6">
                    <Big value={`${formatNumber(size.better_than_last, 0)}%`}>closer than saying &quot;as big as the last one&quot;</Big>
                    <Big value={`${formatNumber(size.close_in_band, 0)}%`}>of closes inside the range that was meant for 80%</Big>
                    <Big value={`${formatNumber(evidence.later.size.close_in_band, 0)}%`}>inside it when learning from the first half of the time only, and testing on the second</Big>
                </div>
            </Section>
            <Section title="How it was tested">
                <div className="space-y-3 px-4 pb-6 text-sm leading-relaxed text-muted lg:px-6">
                    <p>We took {formatNumber(candles, 0)} real 5-minute candles of the NIFTY 50, from {days} days between {formatDate(from)} and {formatDate(to)}. A random half of the {BLOCK} went to the models to learn from, and the other half stayed hidden until the test. We did that {splits} times with different halves, so that one lucky draw can&apos;t fool anyone.</p>
                    {YEARS < 8 && <p>One year is what our source has in 5-minute candles. More years would make the numbers firmer. A calm year also says little about a crash.</p>}
                    <p>Each model saw 21 facts at every close: the last six moves, the shape of the candle, where the price stands in the day, averages, momentum, the gap in the morning and the time. The size uses five: the last candle, the last three, the last hour, what is usual at that time of day, and how wild yesterday was.</p>
                    <p>Costs were set at 1.5 index points for buying and selling once, which is low. Options cost more. SEBI found that about 9 in 10 people who trade futures and options lose money.</p>
                </div>
            </Section>
        </div>
    );
};

export default Evidence;
