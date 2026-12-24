import { useMemo, useState } from 'react';
import { useApi } from '../hooks/useApi';
import { backtest } from '../utils/finance';
import { formatMoney, formatPercent, formatShortMoney } from '../utils/format';
import LineChart from './charts/LineChart';
import { Skeleton, Slider, Tabs } from './ui';

const YEARS = [1, 3, 5, 10];

/** Shows what past investments in a fund would be worth, from its real daily prices. */
const TimeMachine = ({ code, name, compact = false }) => {
    const { data, error } = useApi(`/funds/${code}/history`);
    const [amount, setAmount] = useState(5000);
    const [years, setYears] = useState(5);
    const [mode, setMode] = useState('sip');
    const history = data?.history;

    const available = useMemo(() => (history ? YEARS.filter(y => backtest({ history, amount: 1, years: y, mode: 'once' })) : YEARS), [history]);
    const chosen = available.includes(years) ? years : available.at(-1);
    const result = useMemo(() => (history && chosen ? backtest({ history, amount, years: chosen, mode }) : null), [history, amount, chosen, mode]);
    const series = useMemo(() => (result ? [
        { name: 'Worth', color: 'var(--series-1)', points: result.value },
        { name: 'You put in', color: 'var(--muted)', points: result.paid, dashed: true }
    ] : []), [result]);

    if (error && !data) return <p className="py-10 text-center text-sm text-muted">{error.message}</p>;
    if (data && !result) return <p className="py-10 text-center text-sm text-muted">This fund is too new. It needs at least a year of prices.</p>;

    return (
        <div>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <Tabs small label="Type" value={mode} onChange={setMode} options={[{ value: 'sip', label: 'Every month' }, { value: 'once', label: 'One time' }]} />
                <Tabs small label="Years" value={chosen} onChange={setYears} options={available.map(value => ({ value, label: `${value}Y` }))} />
            </div>
            <div className="mt-5">
                <Slider label={mode === 'sip' ? 'Every month' : 'One time'} prefix="₹" value={amount} onChange={setAmount}
                    min={500} max={mode === 'sip' ? 100000 : 1000000} step={500} />
            </div>
            <div className="mt-4 flex flex-wrap items-end justify-between gap-4" aria-live="polite">
                <div>
                    <p className="text-xs text-muted">You put in {result ? formatShortMoney(result.invested) : '…'}</p>
                    <p className={`${compact ? 'text-4xl' : 'text-3xl'} font-semibold tracking-tight text-text`} data-testid="time-machine-value">{result ? formatMoney(result.current) : '…'}</p>
                </div>
                {result && <p className={`pb-1 text-sm font-semibold ${result.current >= result.invested ? 'text-success' : 'text-danger'}`}>{formatPercent((result.current / result.invested - 1) * 100, 1)} in total</p>}
            </div>
            <div className="mt-3">
                {result
                    ? <LineChart series={series} height={compact ? 190 : 280} axis={!compact} area format={formatMoney} formatAxis={formatShortMoney} measure={false}
                        label={`Value of ${formatMoney(amount)} ${mode === 'sip' ? 'a month' : 'once'} in ${name} over ${chosen} years`} />
                    : <Skeleton className={compact ? 'h-[190px]' : 'h-[280px]'} />}
            </div>
        </div>
    );
};

export default TimeMachine;
