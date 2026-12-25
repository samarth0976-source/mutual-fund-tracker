import { useSearchParams } from 'react-router-dom';
import { PageTabs, PageTitle } from '../components/ui';
import { useTitle } from '../hooks/useTitle';
import Funds from './finder/Funds';
import Ipos from './finder/Ipos';
import Plan from './finder/Plan';
import Plans from './finder/Plans';
import Record from './finder/Record';
import Shares from './finder/Shares';

const TABS = [['plan', 'Your plan', Plan], ['shares', 'Shares', Shares], ['funds', 'Funds & ETFs', Funds], ['ipos', 'IPOs', Ipos], ['record', 'Track record', Record], ['prices', 'My price plans', Plans]];

const Finder = () => {
    const [params, setParams] = useSearchParams();
    const [tab, , Page] = TABS.find(([value]) => value === params.get('for')) || TABS[0];
    useTitle('What to buy', 'Get a plan with exact amounts for your time and risk, the best ranked mutual funds and ETFs, shares rated Buy, Hold or Avoid, and which IPOs to apply for.');

    return (
        <div className="space-y-6">
            <PageTitle title="What to buy">What to buy for your needs, how much, and why. Every rule is tested on the past, and its results are public.</PageTitle>
            <PageTabs label="Look for" options={TABS.map(([value, label]) => ({ value, label }))} value={tab} onChange={(value) => setParams({ for: value }, { replace: true })} />
            <div key={tab} className="page-enter"><Page /></div>
            <p className="rounded-2xl border border-border px-5 py-4 text-sm leading-relaxed text-muted">
                <strong className="font-medium text-text">Nothing here is guaranteed, and you can lose money.</strong> The suggestions are worked out by a computer from past prices and results, by FundX, which is not registered with SEBI as an adviser or research analyst.
                If you must not lose any money, look at bank fixed deposits, PPF or government bonds instead.
            </p>
        </div>
    );
};

export default Finder;
