import { useSearchParams } from 'react-router-dom';
import { PageTabs, PageTitle } from '../components/ui';
import { useTitle } from '../hooks/useTitle';
import Funds from './finder/Funds';
import Ipos from './finder/Ipos';
import Plans from './finder/Plans';
import Record from './finder/Record';
import Shares from './finder/Shares';

const TABS = [['funds', 'Funds & ETFs', Funds], ['shares', 'Shares', Shares], ['ipos', 'IPOs', Ipos], ['record', 'Track record', Record], ['plans', 'My plans', Plans]];

const Finder = () => {
    const [params, setParams] = useSearchParams();
    const [tab, , Page] = TABS.find(([value]) => value === params.get('for')) || TABS[0];
    useTitle('Finder', 'Say how long you can invest and how big a fall you could stand. See which funds, ETFs, shares and IPOs fit, and how often the same choice worked since 2016.');

    return (
        <div className="space-y-6">
            <PageTitle title="Find what fits you">Say what you need. See what has suited people who needed the same, and how often it worked.</PageTitle>
            <PageTabs label="Look for" options={TABS.map(([value, label]) => ({ value, label }))} value={tab} onChange={(value) => setParams({ for: value }, { replace: true })} />
            <div key={tab} className="page-enter"><Page /></div>
            <p className="rounded-2xl border border-border px-5 py-4 text-sm leading-relaxed text-muted">
                <strong className="font-medium text-text">Nothing here is guaranteed, and it isn't advice.</strong> The finder sorts investments by facts about their past and doesn't tell you to buy or sell.
                If you must not lose any money, look at bank fixed deposits, PPF or government bonds instead. For advice about your own situation, ask an adviser registered with SEBI.
            </p>
        </div>
    );
};

export default Finder;
