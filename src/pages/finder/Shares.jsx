import { useState } from 'react';
import SharePick from '../../components/SharePick';
import { LoadError, Section, Skeleton } from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { formatNumber } from '../../utils/format';
import { Compare, Freshness, Preparing, Question } from './parts';

const HORIZONS = [
    { value: 'year', title: 'A year or more', text: 'The better tested one' },
    { value: 'months', title: 'A few months', text: 'About three months, less certain' }
];

const Evidence = ({ evidence }) => {
    const { buy, avoid, everyone, levels, from, weeks } = evidence;
    const rows = (key) => [['Rated Buy', buy[key], 'bg-success'], ['All shares', everyone[key], 'bg-muted/50'], ['Rated Avoid', avoid[key], 'bg-danger']];
    const time = weeks > 20 ? 'a year' : 'three months';
    return (
        <Section title="How these ratings have done" subtitle={`Since ${from}, each year rated by a model that had only seen the years before it`}>
            <div className="grid gap-6 px-4 pb-4 md:grid-cols-3 lg:gap-10 lg:px-6">
                <Compare title="Did better than the typical share" rows={rows('beat')} />
                <Compare title={`Were higher after ${time}`} rows={rows('rose')} />
                <Compare title={`Lost over 20% in ${time}`} rows={rows('fellHard')} />
            </div>
            <div className="space-y-2 px-4 pb-5 text-sm leading-relaxed text-muted lg:px-6">
                <p>So it helps, but only a little: about {Math.round(100 - buy.beat)} of 100 Buy ratings did worse than the typical share. Buy ten or more of them, never one or two, and keep most of your money in funds.</p>
                <p>Patience paid more than the target. Selling at the target made {formatNumber(levels.soldAtTarget, 0)}% on average, and holding for {time} made {formatNumber(levels.held, 0)}%. Selling at the stop-loss made {formatNumber(levels.soldAtStop, 0)}%. These were very good years for Indian shares, and companies that were delisted are missing, so expect less.</p>
            </div>
        </Section>
    );
};

const Shares = () => {
    const [horizon, setHorizon] = useState('year');
    const [showAvoid, setShowAvoid] = useState(false);
    const { data, error, loading, reload } = useApi(`/finder/shares?horizon=${horizon}`, { refreshMs: 60 * 1000 });

    return (
        <div className="space-y-6">
            <Question title="How long do you want to keep them?" options={HORIZONS} value={horizon} onChange={setHorizon} columns="max-w-2xl" />
            {!data ? (error && !loading ? <section className="card"><LoadError error={error} onRetry={reload} /></section> : <><Skeleton className="h-96" /><Skeleton className="h-48" /></>) : (
                <>
                    {data.counts.rated === 0 ? <Preparing progress={data.preparing} /> : (
                        <Section title={showAvoid ? 'Shares to avoid' : 'Shares to buy'} subtitle={`${formatNumber(data.counts.rated, 0)} large shares rated: ${data.counts.buy} Buy, ${data.counts.hold} Hold, ${data.counts.avoid} Avoid. The ${showAvoid ? 'lowest' : 'highest'} scores, with at most three from one sector.`}
                            action={<button onClick={() => setShowAvoid(!showAvoid)} className="link text-sm">{showAvoid ? 'Show what to buy' : 'Show what to avoid'}</button>}>
                            <ol className="divide-y divide-border border-t border-border" data-testid="shares">{(showAvoid ? data.avoid : data.buy).map((share, i) => <SharePick key={share.symbol} share={share} horizon={horizon} evidence={data.evidence} place={i + 1} />)}</ol>
                        </Section>
                    )}
                    <Evidence evidence={data.evidence} />
                    <Section title="How a share is rated">
                        <p className="px-4 pb-5 text-sm leading-relaxed text-muted lg:px-6">Three views count equally: how strong the price has been, how cheap the company is for its profit, sales and cash, and a machine-learning model that has learned from 30 facts about 500 shares at a time over nine years. Buy means the best fifth, without companies that lose money or whose price swings the most. Avoid means the worst fifth. News, court cases and the quality of the management are not included, so read about a company before you buy.</p>
                    </Section>
                    <Freshness data={data} />
                </>
            )}
        </div>
    );
};

export default Shares;
