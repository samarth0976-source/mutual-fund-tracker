import { useSearchParams } from 'react-router-dom';
import { PageTabs, PageTitle } from '../components/ui';
import { useTitle } from '../hooks/useTitle';
import { useSessions } from '../hooks/useSessions';
import Coach from './trade/Coach';
import Evidence from './trade/Evidence';
import Live from './trade/Live';
import Replay from './trade/Replay';

const TABS = [['past', 'Practise on a past day', Replay], ['live', 'Live', Live], ['coach', 'Your coach', Coach], ['evidence', 'Can it be predicted?', Evidence]];

const Trade = () => {
    const [params, setParams] = useSearchParams();
    const history = useSessions();
    const [tab, , Page] = TABS.find(([value]) => value === params.get('mode')) || TABS[0];
    useTitle('Trade lab', 'Practise NIFTY 50 options with play money on real past days, see a tested forecast of the next 5-minute candle, and try to beat the model.');

    return (
        <div className="space-y-5">
            <PageTitle title="Trade lab">Practise NIFTY options with play money, and see what a computer can and can&apos;t know about the next candle.</PageTitle>
            <PageTabs label="Mode" options={TABS.map(([value, label]) => ({ value, label }))} value={tab} onChange={(value) => setParams({ mode: value }, { replace: true })} />
            <div key={tab} className="page-enter"><Page history={history} /></div>
            <p className="rounded-2xl border border-border px-5 py-4 text-sm leading-relaxed text-muted">
                <strong className="font-medium text-text">This is practice, not proof.</strong> Doing well here doesn&apos;t mean you would with real money: orders fill perfectly, and nothing hurts. SEBI found that about 9 in 10 people who trade futures and options lose money. Nothing here is a suggestion to trade.
            </p>
        </div>
    );
};

export default Trade;
