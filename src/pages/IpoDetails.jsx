import { useState } from 'react';
import { Check, ExternalLink, ShieldAlert } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import BackButton from '../components/BackButton';
import { BarList, Columns } from '../components/charts/Bars';
import { Avatar, Badge, Facts, LoadError, Masonry, Return, Section, Slider, Spinner, Tabs } from '../components/ui';
import { useApi } from '../hooks/useApi';
import { useTitle } from '../hooks/useTitle';
import { formatDate, formatMoney, formatNumber, formatPrice, formatShortMoney } from '../utils/format';
import { costOf, priceBand, todayInIndia } from '../utils/ipo';

const Timeline = ({ ipo }) => {
    const today = todayInIndia();
    const steps = [['Opens', ipo.openDate], ['Closes', ipo.closeDate], ['Allotment', ipo.allotmentDate], ['Listing', ipo.listingDate]];
    return (
        <ol className="grid grid-cols-4">
            {steps.map(([label, date], i) => {
                const done = date && date <= today;
                return (
                    <li key={label} className="relative isolate text-center">
                        {i > 0 && <span className={`absolute left-[calc(-50%+12px)] right-[calc(50%+12px)] top-[11px] h-0.5 ${done ? 'bg-primary' : 'bg-border'}`} />}
                        <span className={`relative mx-auto flex h-6 w-6 items-center justify-center rounded-full ${done ? 'bg-primary text-background' : 'border-2 border-border bg-surface'}`}>{done && <Check className="h-3.5 w-3.5" />}</span>
                        <p className="mt-2 text-sm font-medium text-text">{label}</p>
                        <p className="text-xs text-muted">{date ? formatDate(date) : 'Not set'}</p>
                    </li>
                );
            })}
        </ol>
    );
};

const Points = ({ title, icon: Icon, tone, items }) => (
    <Section title={title}>
        <ul className="space-y-3 px-4 pb-5 lg:px-6">
            {items.map(text => <li key={text} className="flex gap-3 text-sm leading-relaxed text-muted"><Icon className={`mt-0.5 h-4 w-4 flex-shrink-0 ${tone}`} />{text}</li>)}
        </ul>
    </Section>
);

const Financials = ({ financials }) => {
    const [title, setTitle] = useState(financials[0].title);
    return (
        <Section title="Results" subtitle="In crore rupees">
            <div className="px-4 pb-5 lg:px-6">
                <Tabs small label="Result" value={title} onChange={setTitle} options={financials.map(f => ({ value: f.title, label: f.title }))} />
                <div className="mt-5"><Columns items={financials.find(f => f.title === title).yearly} format={(value) => formatNumber(value, 1)} /></div>
            </div>
        </Section>
    );
};

const IpoDetails = () => {
    const { id } = useParams();
    const { data, error, loading, reload } = useApi(`/ipo/${encodeURIComponent(id)}`);
    const [lots, setLots] = useState(1);
    const ipo = data?.ipo;
    useTitle(ipo && `${ipo.name} IPO`, ipo && `${ipo.name} IPO: dates, price band, smallest amount to apply, demand, company results, strengths and risks.`);

    if (!ipo) {
        return <div className="space-y-4"><BackButton fallback="/ipo" />{error && !loading ? <LoadError error={error} onRetry={error.status === 404 ? null : reload} /> : <Spinner />}</div>;
    }
    // SME issues can ask for more than one lot
    const smallest = Math.max(1, Math.ceil((ipo.minShares || 0) / (ipo.lotSize || 1)));
    const cost = costOf(ipo.lotSize, ipo);
    const chosen = Math.max(lots, smallest);
    const financials = ipo.financials.filter(f => f.yearly.length);

    return (
        <div className="space-y-5 lg:space-y-6">
            <BackButton fallback="/ipo" />
            <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
                <div className="flex gap-4">
                    <Avatar name={ipo.name} className="h-14 w-14 text-lg" />
                    <div>
                        <h1 className="font-display text-2xl font-semibold tracking-tight lg:text-4xl">{ipo.name}</h1>
                        <div className="mt-2 flex flex-wrap gap-2"><Badge tone={ipo.type === 'SME' ? 'accent' : 'primary'}>{ipo.type}</Badge>{ipo.sector && <Badge>{ipo.sector}</Badge>}</div>
                    </div>
                </div>
                <div className="flex flex-wrap gap-2">
                    {ipo.listingPrice && ipo.symbol && <Link to={`/stock/${encodeURIComponent(ipo.symbol)}`} className="button-main">See the stock</Link>}
                    {ipo.prospectusUrl && <a href={ipo.prospectusUrl} target="_blank" rel="noopener noreferrer" className="button-quiet">Prospectus <ExternalLink className="h-4 w-4" /></a>}
                    {ipo.allotmentUrl && <a href={ipo.allotmentUrl} target="_blank" rel="noopener noreferrer" className="button-quiet">Check allotment <ExternalLink className="h-4 w-4" /></a>}
                </div>
            </div>

            <section className="card p-5 lg:p-7" aria-label="Dates"><Timeline ipo={ipo} /></section>

            <Masonry>
                <Section title="The offer">
                    <div className="px-4 pb-3 lg:px-6"><Facts rows={[
                        ['Price band', priceBand(ipo)],
                        ['Shares in one lot', ipo.lotSize ? formatNumber(ipo.lotSize, 0) : '—'],
                        ['Issue size', formatShortMoney(ipo.issueSize)],
                        ['Face value', ipo.faceValue ? formatPrice(ipo.faceValue) : '—'],
                        ['Registrar', ipo.registrar || '—'],
                        ...(ipo.listingPrice ? [['Listing price', formatPrice(ipo.listingPrice)], ['Listing gain', <Return key="gain" value={(ipo.listingPrice / ipo.issuePrice - 1) * 100} />]] : [])
                    ]} /></div>
                </Section>
                {cost && (
                    <Section title="How much would I need?" subtitle={`At the highest price, ${priceBand({ issuePrice: ipo.maxPrice || ipo.issuePrice })} a share`}>
                        <div className="px-4 pb-6 lg:px-6">
                            <Slider label="Lots" value={chosen} onChange={(value) => setLots(Math.round(value))} min={smallest} max={Math.max(smallest + 5, Math.floor(200000 / cost))} />
                            <p className="mt-4 text-3xl font-semibold tracking-tight">{formatMoney(cost * chosen)}</p>
                            <p className="mt-1 text-sm text-muted">for {formatNumber(ipo.lotSize * chosen, 0)} shares. {ipo.type === 'SME' ? 'Check the minimum in the prospectus: SME issues can ask for more than one lot.' : 'Individual investors can apply for up to ₹2 lakh.'}</p>
                        </div>
                    </Section>
                )}
                {ipo.subscription.length > 0 && <Section title="Demand so far" subtitle="Times subscribed"><div className="px-4 pb-5 lg:px-6"><BarList items={ipo.subscription.map(s => ({ name: s.name, percent: s.times }))} unit="x" /></div></Section>}
                {financials.length > 0 && <Financials financials={financials} />}
                {ipo.strengths.length > 0 && <Points title="Strengths" icon={Check} tone="text-success" items={ipo.strengths} />}
                {ipo.risks.length > 0 && <Points title="Risks" icon={ShieldAlert} tone="text-danger" items={ipo.risks} />}
                {ipo.about && <Section title="About" subtitle={[ipo.founded && `Founded ${ipo.founded}`, ipo.managingDirector && `Led by ${ipo.managingDirector}`].filter(Boolean).join(' • ')}><p className="px-4 pb-5 text-sm leading-relaxed text-muted lg:px-6">{ipo.about}</p></Section>}
            </Masonry>
        </div>
    );
};

export default IpoDetails;
