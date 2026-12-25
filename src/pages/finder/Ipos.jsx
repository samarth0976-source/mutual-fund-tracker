import { Link } from 'react-router-dom';
import { Badge, LoadError, Return, Section, Skeleton } from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { formatDate, formatMoney, formatNumber, formatUpdated } from '../../utils/format';
import { costOf, priceBand } from '../../utils/ipo';
import { Verdict } from './parts';

const levelName = ({ from, to }) => (to === null ? `Over ${from} times` : from === 0 ? `Under ${to} times` : `${from} to ${to} times`);

const Demand = ({ levels, listed }) => (
    <Section title="Demand told the most" subtitle={`How ${listed} recent IPOs opened on their first day, by how many times they were subscribed`}>
        <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
                <thead><tr className="border-b border-border text-xs text-muted"><th className="px-4 py-2 font-medium lg:px-6">Subscribed</th><th className="px-3 py-2 text-right font-medium">Opened higher</th><th className="px-3 py-2 text-right font-medium">Middle result</th><th className="px-3 py-2 text-right font-medium">Worst</th><th className="px-4 py-2 text-right font-medium lg:px-6">Best</th></tr></thead>
                {['Mainboard', 'SME'].map(type => (
                    <tbody key={type} className="divide-y divide-border border-b border-border last:border-0">
                        <tr><th colSpan={5} className="bg-fill px-4 py-1.5 text-xs font-medium text-muted lg:px-6">{type}</th></tr>
                        {levels.filter(level => level.type === type).map(level => (
                            <tr key={level.from}>
                                <td className="px-4 py-2.5 lg:px-6">{levelName(level)} <span className="text-xs text-muted">({level.count})</span></td>
                                {level.count ? <>
                                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{level.openedHigher}%</td>
                                    <td className="px-3 py-2.5 text-right"><Return value={level.middle} digits={1} /></td>
                                    <td className="px-3 py-2.5 text-right"><Return value={level.worst} digits={1} /></td>
                                    <td className="px-4 py-2.5 text-right lg:px-6"><Return value={level.best} digits={1} /></td>
                                </> : <td colSpan={4} className="px-4 py-2.5 text-right text-muted lg:px-6">None yet</td>}
                            </tr>
                        ))}
                    </tbody>
                ))}
            </table>
        </div>
        <p className="px-4 py-4 text-sm leading-relaxed text-muted lg:px-6">These are small numbers of IPOs, and the first day says nothing about later. When demand is high, most applicants get no shares.</p>
    </Section>
);

const IpoRow = ({ ipo, children }) => (
    <li><Link to={`/ipo/${ipo.id}`} className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 px-4 py-3.5 transition-colors hover:bg-fill lg:px-6">
        <span className="min-w-0"><span className="flex items-center gap-2"><span className="truncate text-sm font-medium text-text">{ipo.name}</span><Badge tone={ipo.type === 'SME' ? 'accent' : 'plain'}>{ipo.type}</Badge></span>
            <span className="block text-xs text-muted">{children}</span></span>
        <span className="text-right text-sm tabular-nums">{ipo.subscription ? <><span className="block font-semibold">{formatNumber(ipo.subscription)}x</span><span className="text-xs text-muted">subscribed</span></> : <><span className="block font-medium">{priceBand(ipo)}</span><span className="text-xs text-muted">a share</span></>}</span>
        {ipo.verdict && <Verdict value={ipo.verdict} />}
    </Link></li>
);

const describeDemand = ({ subscription, demand }) => (!subscription ? 'Demand isn\'t known' : demand?.count ? `${demand.openedHigher}% of ${demand.count} IPOs with similar demand opened higher` : 'No similar IPOs to compare with yet');

const Ipos = () => {
    const { data, error, loading, reload } = useApi('/finder/ipos', { refreshMs: 5 * 60 * 1000 });
    if (!data) return error && !loading ? <section className="card"><LoadError error={error} onRetry={reload} /></section> : <><Skeleton className="h-80" /><Skeleton className="mt-5 h-48" /></>;
    return (
        <div className="space-y-6">
            <p className="max-w-3xl text-sm leading-relaxed text-muted"><strong className="font-medium text-text">For selling on the first day.</strong> Apply means that at least 80% of recent IPOs with the same demand opened higher. Maybe means 60 to 80%, and Skip means less. Before bids come in, wait. For keeping an IPO longer, look at the company first, as at any share.</p>
            <Section title="Open now" subtitle={data.open.length ? 'Demand is clearest on the last afternoon, because large investors bid late' : null}>
                {data.open.length ? <ul className="divide-y divide-border">{data.open.map(ipo => <IpoRow key={ipo.id} ipo={ipo}>{ipo.subscription ? describeDemand(ipo) : 'No bids counted yet'} • Closes {formatDate(ipo.closeDate)}</IpoRow>)}</ul>
                    : <p className="px-4 pb-6 text-sm text-muted lg:px-6">No IPOs are open right now.</p>}
            </Section>
            {data.upcoming.length > 0 && <Section title="Opening soon" subtitle="Nothing can be said about demand before bidding starts"><ul className="divide-y divide-border">{data.upcoming.map(ipo => <IpoRow key={ipo.id} ipo={ipo}>Opens {formatDate(ipo.openDate)} • From {formatMoney(costOf(ipo.minShares || ipo.lotSize, ipo))}</IpoRow>)}</ul></Section>}
            {data.waiting.length > 0 && <Section title="Closed, not listed yet" subtitle="Too late to apply. This is how others with the same demand opened."><ul className="divide-y divide-border">{data.waiting.map(ipo => <IpoRow key={ipo.id} ipo={ipo}>{describeDemand(ipo)}{ipo.listingDate && ` • Lists ${formatDate(ipo.listingDate)}`}</IpoRow>)}</ul></Section>}
            <Demand levels={data.levels} listed={data.listed} />
            <p className="text-xs text-muted">Updated {formatUpdated(data.updatedAt)}.</p>
        </div>
    );
};

export default Ipos;
