import { useState } from 'react';
import { Building2, Calendar, RefreshCw } from 'lucide-react';
import { LoadError, Return, Skeleton, Tabs } from '../components/ui';
import { useApi } from '../hooks/useApi';
import { formatDate, formatNumber, formatPrice, formatUpdated } from '../utils/format';

const EMPTY_MESSAGES = {
    ongoing: 'No IPOs are open right now. See the upcoming ones for what opens next.',
    upcoming: 'No upcoming IPOs have been announced.',
    closed: 'There are no recent IPOs to show.'
};

const priceBand = ({ minPrice, maxPrice, issuePrice }) => {
    if (minPrice && maxPrice && minPrice !== maxPrice) return `₹${formatNumber(minPrice, 0)}–${formatNumber(maxPrice, 0)}`;
    const price = maxPrice || issuePrice;
    return price ? `₹${formatNumber(price, 0)}` : '—';
};

const Fact = ({ label, children }) => (
    <div className="bg-background rounded-xl p-3">
        <p className="text-xs text-muted mb-1">{label}</p>
        <p className="text-sm lg:text-base font-semibold text-text">{children}</p>
    </div>
);

const IpoCard = ({ ipo, status }) => (
    <article className="bg-surface border border-border rounded-xl lg:rounded-2xl p-4 lg:p-5">
        <div className="flex items-start justify-between gap-3 mb-2">
            <h2 className="text-base font-semibold text-text">{ipo.name}</h2>
            <span className={`px-2 py-0.5 rounded text-xs flex-shrink-0 ${ipo.type === 'SME' ? 'bg-secondary/15 text-secondary' : 'bg-accent/15 text-accent'}`}>{ipo.type}</span>
        </div>
        <p className="flex items-center gap-1.5 text-xs lg:text-sm text-muted mb-4">
            <Calendar className="w-3.5 h-3.5" />
            {ipo.openDate ? `${formatDate(ipo.openDate)}${ipo.closeDate ? ` – ${formatDate(ipo.closeDate)}` : ''}` : 'Dates not announced'}
        </p>
        <div className="grid grid-cols-2 gap-2">
            <Fact label={status === 'closed' ? 'Issue price' : 'Price band'}>{priceBand(ipo)}</Fact>
            {status === 'closed'
                ? <Fact label="Subscribed">{ipo.subscription === null ? '—' : `${formatNumber(ipo.subscription)}x`}</Fact>
                : <Fact label="Lot size">{ipo.lotSize ? `${formatNumber(ipo.lotSize, 0)} shares` : '—'}</Fact>}
            {status === 'ongoing' && ipo.subscription !== null && <Fact label="Subscribed so far">{formatNumber(ipo.subscription)}x</Fact>}
            {ipo.isListed ? (
                <>
                    <Fact label="Listing price">{formatPrice(ipo.listingPrice)}</Fact>
                    <Fact label="Listing gain"><Return value={ipo.listingGain} /></Fact>
                </>
            ) : ipo.listingDate && <Fact label="Expected listing">{formatDate(ipo.listingDate)}</Fact>}
        </div>
    </article>
);

const IPO = () => {
    const { data, error, loading, reload } = useApi('/ipo');
    const [selected, setSelected] = useState(null);

    // Start with whatever has something to show
    const tab = selected || (data && !data.ongoing.length ? 'upcoming' : 'ongoing');
    const tabs = ['ongoing', 'upcoming', 'closed'].map(value => ({
        value,
        label: `${value[0].toUpperCase()}${value.slice(1)}${data ? ` (${data[value].length})` : ''}`
    }));

    return (
        <div className="space-y-4 lg:space-y-6">
            <div className="flex items-center justify-between gap-4">
                <div>
                    <h1 className="text-xl lg:text-2xl font-bold text-text mb-1">IPOs</h1>
                    <p className="text-muted text-sm">{data ? `Updated ${formatUpdated(data.updatedAt)}` : 'Mainboard and SME issues'}</p>
                </div>
                <button onClick={reload} disabled={loading} aria-label="Refresh IPOs" className="p-2.5 rounded-xl border border-border text-muted hover:text-text disabled:opacity-50">
                    <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                </button>
            </div>

            <Tabs label="IPO status" options={tabs} value={tab} onChange={setSelected} />

            {!data && error && !loading && <div className="bg-surface border border-border rounded-xl"><LoadError error={error} onRetry={reload} /></div>}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 lg:gap-4">
                {!data && (loading || !error) && Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-52" />)}
                {data?.[tab].map(ipo => <IpoCard key={ipo.id} ipo={ipo} status={tab} />)}
            </div>
            {data && !data[tab].length && (
                <div className="flex flex-col items-center gap-3 py-14 text-center text-muted">
                    <Building2 className="w-12 h-12" />
                    <p>{EMPTY_MESSAGES[tab]}</p>
                </div>
            )}
            <p className="text-xs text-muted">Dates and prices can change. Check the company's prospectus before applying.</p>
        </div>
    );
};

export default IPO;
