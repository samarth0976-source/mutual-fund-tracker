import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApi } from '../hooks/useApi';
import { Compare, Verdict } from '../pages/finder/parts';
import { formatNumber } from '../utils/format';
import { ShareDetails } from './SharePick';
import { Return, Section, Tabs } from './ui';

const HORIZONS = [{ value: 'year', label: 'A year or more' }, { value: 'months', label: 'A few months' }];

/** The rating on a share's own page. Nothing for shares that aren't rated. */
export const ShareRating = ({ symbol }) => {
    const [horizon, setHorizon] = useState('year');
    const { data } = useApi(`/finder/share?symbol=${encodeURIComponent(symbol)}`);
    if (!data) return null;
    const share = data.horizons[horizon];
    return (
        <Section title="Should you buy it?" subtitle={`Rated every day against ${data.rated} large, well-traded shares`} action={<Tabs small label="Time" options={HORIZONS} value={horizon} onChange={setHorizon} />}>
            <div className="space-y-5 px-4 pb-6 lg:px-6">
                <p className="flex flex-wrap items-center gap-3 text-sm text-muted"><Verdict value={share.verdict} large /> <span>Scores {formatNumber(share.score, 0)} of 100. {share.verdict === 'hold' ? 'Fine to keep, but not among the best to buy now.' : share.verdict === 'avoid' ? 'Shares that scored this low did worse than most.' : 'It is among the best fifth, profitable and not too wild.'}</span></p>
                <ShareDetails share={share} horizon={horizon} evidence={share.evidence} />
                <p className="text-xs text-muted">See <Link to="/finder?for=shares" className="link">how these ratings have done</Link>. They can be wrong: of 100 shares rated Buy, about {Math.round(100 - share.evidence.buy.beat)} did worse than the typical share.</p>
            </div>
        </Section>
    );
};

/** The rank on a fund's own page. Nothing for funds that aren't ranked. */
export const FundRating = ({ code }) => {
    const { data } = useApi(`/finder/fund?code=${encodeURIComponent(code)}`);
    if (!data) return null;
    const { fund, evidence } = data;
    const group = fund.verdict === 'avoid' ? evidence.worst : evidence.best;
    return (
        <Section title="Should you buy it?" subtitle={`Ranked against ${fund.of} ${fund.type} funds by the last year, the last three years and how steadily it did better`}>
            <div className="grid gap-6 px-4 pb-6 lg:grid-cols-2 lg:gap-12 lg:px-6">
                <div>
                    <p className="flex flex-wrap items-center gap-3 text-sm text-muted"><Verdict value={fund.verdict} large /> <span><strong className="text-text">Place {fund.place} of {fund.of}</strong></span></p>
                    <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
                        {[['Last year', <Return key="y" value={fund.year} digits={1} />], ['3 years, a year', <Return key="t" value={fund.threeYears} digits={1} />], ['Better months', `${fund.months}%`]].map(([label, value]) => <div key={label}><dt className="text-xs text-muted">{label}</dt><dd className="mt-0.5 font-semibold">{value}</dd></div>)}
                    </dl>
                    <p className="mt-2 text-xs text-muted">Ahead of or behind the average {fund.type} fund.</p>
                </div>
                {fund.verdict === 'hold' ? <p className="text-sm leading-relaxed text-muted">It is in the middle of its type. Fine to keep, but for new money there are <Link to="/finder?for=funds" className="link">higher ranked {fund.type} funds</Link>.</p>
                    : <div><Compare title={`How often the ${fund.verdict === 'buy' ? 'top' : 'bottom'} three did better than most of their type`} rows={[['Next year', group.year.beat, fund.verdict === 'buy' ? 'bg-success' : 'bg-danger'], ['Next 3 years', group.threeYears.beat, fund.verdict === 'buy' ? 'bg-success' : 'bg-danger'], ['Pure chance', 50, 'bg-muted/50']]} />
                        <p className="mt-3 text-xs text-muted">Tested every quarter from {data.from} to {data.to}, with funds that closed.</p></div>}
            </div>
        </Section>
    );
};
