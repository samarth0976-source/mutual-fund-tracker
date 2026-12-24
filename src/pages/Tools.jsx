import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import LineChart from '../components/charts/LineChart';
import SecurityPicker from '../components/SecurityPicker';
import TimeMachine from '../components/TimeMachine';
import { PageTabs, PageTitle, Section, Slider } from '../components/ui';
import { useTitle } from '../hooks/useTitle';
import { afterInflation, monthlyForGoal, projectSip, projectWithdrawals } from '../utils/finance';
import { formatMoney, formatShortMoney } from '../utils/format';

const TABS = [['sip', 'SIP'], ['once', 'Lump sum'], ['goal', 'Goal'], ['withdraw', 'Withdrawals'], ['timemachine', 'Time machine']].map(([value, label]) => ({ value, label }));
const DEFAULTS = {
    sip: { monthly: 10000, years: 15, rate: 12, stepUp: 0, inflation: 6 },
    once: { initial: 200000, years: 10, rate: 12, inflation: 6 },
    goal: { target: 5000000, years: 12, rate: 12, stepUp: 0, initial: 0, inflation: 0 },
    withdraw: { amount: 5000000, monthly: 30000, years: 25, rate: 9 }
};

/** Years as chart points. Chart times are in seconds, so a year is used as if it were one. */
const toPoints = (rows, key) => rows.map(row => [row.year, row[key]]);
const formatYear = (year) => (Math.round(year) === 0 ? 'Start' : `Year ${Math.round(year)}`);

const Result = ({ headline, value, children, series }) => (
    <Section className="h-full">
        <div className="p-5 lg:p-7">
            <p className="text-sm text-muted">{headline}</p>
            <p className="mt-1 break-words text-4xl font-semibold tracking-tight text-text lg:text-5xl" data-testid="tool-result" aria-live="polite">{value}</p>
            <div className="mt-2 text-sm leading-relaxed text-muted">{children}</div>
            {series.length > 0 && (
                <div className="mt-6">
                    <LineChart series={series} height={260} area measure={false} format={formatMoney} formatAxis={formatShortMoney} formatTime={formatYear} label={headline} />
                    <p className="mt-3 flex gap-5 text-xs text-muted">{series.map(line => <span key={line.name} className="flex items-center gap-2"><span className="h-0.5 w-4 rounded" style={{ background: line.color }} />{line.name}</span>)}</p>
                </div>
            )}
        </div>
    </Section>
);

const Frame = ({ controls, children }) => (
    <div className="grid items-stretch gap-5 lg:grid-cols-[380px_1fr] lg:gap-6">
        <section className="card space-y-6 p-5 lg:p-6" aria-label="Your numbers">{controls}</section>
        {children}
    </div>
);

const growthSeries = (rows) => [
    { name: 'Worth', color: 'var(--series-1)', points: toPoints(rows, 'value') },
    { name: 'You put in', color: 'var(--muted)', points: toPoints(rows, 'invested'), dashed: true }
];

const Growth = ({ values, set, once }) => {
    const rows = useMemo(() => projectSip(once ? { ...values, monthly: 0 } : values), [values, once]);
    const last = rows.at(-1);
    return (
        <Frame controls={(
            <>
                {once
                    ? <Slider label="Invested once" prefix="₹" {...set('initial')} min={1000} max={10000000} step={1000} />
                    : <Slider label="Every month" prefix="₹" {...set('monthly')} min={500} max={200000} step={500} />}
                <Slider label="For" suffix=" years" {...set('years')} min={1} max={40} />
                <Slider label="Return a year" suffix="%" {...set('rate')} min={1} max={30} step={0.5} />
                {!once && <Slider label="Raise it every year by" suffix="%" {...set('stepUp')} min={0} max={25} />}
                <Slider label="Prices rise by" suffix="%" {...set('inflation')} min={0} max={12} step={0.5} />
            </>
        )}>
            <Result headline={`After ${values.years} years you could have`} value={formatMoney(last.value)} series={growthSeries(rows)}>
                You put in {formatMoney(last.invested)} and it grows by {formatMoney(last.value - last.invested)}.
                {values.inflation > 0 && <> It would buy what {formatMoney(afterInflation(last.value, values.years, values.inflation))} buys today.</>}
            </Result>
        </Frame>
    );
};

const Goal = ({ values, set }) => {
    const target = values.target * (1 + values.inflation / 100) ** values.years;
    const monthly = monthlyForGoal({ ...values, target });
    const rows = useMemo(() => projectSip({ ...values, monthly }), [values, monthly]);
    return (
        <Frame controls={(
            <>
                <Slider label="I need" prefix="₹" {...set('target')} min={50000} max={100000000} step={50000} />
                <Slider label="In" suffix=" years" {...set('years')} min={1} max={40} />
                <Slider label="Already saved" prefix="₹" {...set('initial')} min={0} max={20000000} step={10000} />
                <Slider label="Return a year" suffix="%" {...set('rate')} min={1} max={30} step={0.5} />
                <Slider label="Raise it every year by" suffix="%" {...set('stepUp')} min={0} max={25} />
                <Slider label="Cost of the goal rises by" suffix="%" {...set('inflation')} min={0} max={12} step={0.5} />
            </>
        )}>
            <Result headline={monthly ? 'Invest every month' : 'You are already there'} value={monthly ? formatMoney(monthly) : 'Nothing more needed'} series={growthSeries(rows)}>
                {monthly > 0
                    ? <>to reach {formatMoney(target)} in {values.years} years{values.stepUp > 0 && `, raising it ${values.stepUp}% every year`}.</>
                    : <>What you have saved could grow to {formatMoney(rows.at(-1).value)} on its own.</>}
            </Result>
        </Frame>
    );
};

const Withdraw = ({ values, set }) => {
    const { rows, lastsMonths } = useMemo(() => projectWithdrawals(values), [values]);
    const last = rows.at(-1);
    return (
        <Frame controls={(
            <>
                <Slider label="Invested" prefix="₹" {...set('amount')} min={100000} max={100000000} step={50000} />
                <Slider label="Take out every month" prefix="₹" {...set('monthly')} min={1000} max={1000000} step={1000} />
                <Slider label="For" suffix=" years" {...set('years')} min={1} max={40} />
                <Slider label="Return a year" suffix="%" {...set('rate')} min={1} max={20} step={0.5} />
            </>
        )}>
            <Result headline={lastsMonths === null ? `Left after ${values.years} years` : 'The money lasts for'}
                value={lastsMonths === null ? formatMoney(last.value) : `${Math.floor(lastsMonths / 12)} years ${lastsMonths % 12} months`}
                series={[{ name: 'Money left', color: 'var(--series-1)', points: toPoints(rows, 'value') }]}>
                You take out {formatMoney(last.withdrawn)} in total.
            </Result>
        </Frame>
    );
};

const PastPrices = () => {
    const [fund, setFund] = useState({ itemId: '122639', name: 'Parag Parikh Flexi Cap Fund' });
    return (
        <div className="grid items-start gap-5 lg:grid-cols-[380px_1fr] lg:gap-6">
            <section className="card p-5 lg:p-6" aria-label="Fund">
                <p className="text-sm text-muted">If you had invested in</p>
                <p className="mb-5 mt-1 text-lg font-semibold text-text">{fund.name}</p>
                <SecurityPicker types={['mf']} label="Find another fund" placeholder="Try another fund" onPick={setFund} />
            </section>
            <section className="card p-5 lg:p-7" aria-label="Result"><TimeMachine key={fund.itemId} code={fund.itemId} name={fund.name} /></section>
        </div>
    );
};

const Tools = () => {
    const [params, setParams] = useSearchParams();
    const tab = TABS.some(t => t.value === params.get('tool')) ? params.get('tool') : 'sip';
    const [values, setValues] = useState(DEFAULTS);
    useTitle('Tools', 'SIP, lump sum, goal and withdrawal calculators, and a time machine that uses real past prices.');

    const set = (name) => ({ value: values[tab][name], onChange: (value) => setValues({ ...values, [tab]: { ...values[tab], [name]: value } }) });
    const props = { values: values[tab], set };

    return (
        <div className="space-y-6">
            <PageTitle title="Tools">Move the sliders, or click a number to type it</PageTitle>
            <PageTabs label="Tool" options={TABS} value={tab} onChange={(value) => setParams({ tool: value }, { replace: true })} />
            <div key={tab} className="page-enter">
                {tab === 'sip' && <Growth {...props} />}
                {tab === 'once' && <Growth {...props} once />}
                {tab === 'goal' && <Goal {...props} />}
                {tab === 'withdraw' && <Withdraw {...props} />}
                {tab === 'timemachine' && <PastPrices />}
            </div>
            <p className="text-xs text-muted">{tab === 'timemachine' ? 'Uses real daily prices, before tax.' : 'An estimate with a steady return, before tax. Real returns go up and down.'}</p>
        </div>
    );
};

export default Tools;
