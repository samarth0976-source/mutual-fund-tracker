import { useState } from 'react';
import { ArrowUpRight, Building2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Avatar, Badge, EmptyState, LoadError, PageTitle, Return, Section, Skeleton, Tabs } from '../components/ui';
import { useApi } from '../hooks/useApi';
import { useTitle } from '../hooks/useTitle';
import { formatDate, formatMoney, formatNumber, formatPrice, formatUpdated } from '../utils/format';
import { costOf, priceBand } from '../utils/ipo';

const EMPTY_MESSAGES = {
    ongoing: 'See the upcoming ones for what opens next.',
    upcoming: 'New ones appear here as soon as they are announced.',
    closed: 'There are no recent IPOs to show.'
};

const Fact = ({ label, children }) => <div><dt className="text-xs text-muted">{label}</dt><dd className="mt-0.5 text-sm font-semibold tabular-nums text-text">{children}</dd></div>;

const IpoCard = ({ ipo, status }) => (
    <article className="card group relative flex flex-col p-5 transition hover:-translate-y-0.5 hover:border-primary/60 hover:shadow-float">
        <div className="flex items-start gap-3">
            <Avatar name={ipo.name} className="h-11 w-11 text-sm" />
            <div className="min-w-0 flex-1">
                <h2 className="font-semibold leading-snug text-text"><Link to={`/ipo/${ipo.id}`} className="after:absolute after:inset-0">{ipo.name}</Link></h2>
                <p className="mt-0.5 text-xs text-muted">{ipo.openDate ? `${formatDate(ipo.openDate)}${ipo.closeDate ? ` – ${formatDate(ipo.closeDate)}` : ''}` : 'Dates not announced'}</p>
            </div>
            <Badge tone={ipo.type === 'SME' ? 'accent' : 'primary'}>{ipo.type}</Badge>
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-border pt-4">
            <Fact label={status === 'closed' ? 'Issue price' : 'Price band'}>{priceBand(ipo)}</Fact>
            {status === 'closed'
                ? <Fact label="Subscribed">{ipo.subscription === null ? '—' : `${formatNumber(ipo.subscription)}x`}</Fact>
                : <Fact label="Smallest amount">{formatMoney(costOf(ipo.minShares || ipo.lotSize, ipo))}</Fact>}
            {status === 'ongoing' && ipo.subscription !== null && <Fact label="Subscribed so far">{formatNumber(ipo.subscription)}x</Fact>}
            {ipo.isListed ? (
                <><Fact label="Listing price">{formatPrice(ipo.listingPrice)}</Fact><Fact label="Listing gain"><Return value={ipo.listingGain} /></Fact></>
            ) : ipo.listingDate && <Fact label="Expected listing">{formatDate(ipo.listingDate)}</Fact>}
        </dl>
        <ArrowUpRight className="absolute bottom-5 right-5 h-4 w-4 text-muted opacity-0 transition group-hover:opacity-100" />
    </article>
);

/** Companies that have said they will list, but not when */
const Undated = ({ ipos }) => (ipos.length > 0 && (
    <Section title="Expected, no dates yet">
        <ul className="grid gap-x-4 px-2 pb-4 sm:grid-cols-2 lg:grid-cols-4 lg:px-4">
            {ipos.map(ipo => (
                <li key={ipo.id}><Link to={`/ipo/${ipo.id}`} className="flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-fill"><Avatar name={ipo.name} className="h-9 w-9 text-xs" /><span className="truncate text-sm font-medium text-text">{ipo.name}</span></Link></li>
            ))}
        </ul>
    </Section>
));

const IPO = () => {
    const { data, error, loading, reload } = useApi('/ipo');
    const [selected, setSelected] = useState(null);
    useTitle('IPOs', 'Open, upcoming and recent IPOs in India: dates, price band, demand and how they listed.');

    // Start with whatever has something to show
    const tab = selected || (data && !data.ongoing.length ? 'upcoming' : 'ongoing');
    const tabs = [['ongoing', 'Open'], ['upcoming', 'Upcoming'], ['closed', 'Closed']].map(([value, label]) => ({ value, label: `${label}${data ? ` (${data[value].length})` : ''}` }));

    return (
        <div className="space-y-5">
            <PageTitle title="IPOs" action={<Tabs label="IPO status" options={tabs} value={tab} onChange={setSelected} />}>{data ? `Updated ${formatUpdated(data.updatedAt)}` : 'Mainboard and SME issues'}</PageTitle>
            {!data && error && !loading && <div className="card"><LoadError error={error} onRetry={reload} /></div>}
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {!data && (loading || !error) && Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-52" />)}
                {data?.[tab].filter(ipo => ipo.openDate || tab !== 'upcoming').map(ipo => <IpoCard key={ipo.id} ipo={ipo} status={tab} />)}
            </div>
            {data && tab === 'upcoming' && <Undated ipos={data.upcoming.filter(ipo => !ipo.openDate)} />}
            {data && !data[tab].length && <div className="card"><EmptyState icon={Building2} title={tab === 'ongoing' ? 'No IPOs are open right now' : 'Nothing here yet'}>{EMPTY_MESSAGES[tab]}</EmptyState></div>}
            <p className="text-xs text-muted">Dates and prices can change. Check the company's prospectus before applying.</p>
        </div>
    );
};

export default IPO;
