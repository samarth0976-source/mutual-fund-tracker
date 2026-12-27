import { useMemo } from 'react';
import { formatNumber } from '../../utils/format';
import { Return } from '../ui';
import CandleChart from './CandleChart';
import { BeatModel, ForecastBar } from './Forecast';
import OptionPanel from './OptionPanel';
import Positions, { Money } from './Positions';

/**
 * The whole trading desk, for a past day or for now.
 *   market:  { candles, forming, forecast, ranges, today, price, change, vix, clock, progress }
 *   options: { rows, lot, days, expected, expiries, expiry, onExpiry }
 *   trading: { account, orders, exits, marks, track, onPlace, onClose, onCloseAll, canTrade, why }
 *   game:    { state, canCall, onCall }
 */
const Desk = ({ market, options, trading, game, controls, notice, below }) => {
    const { candles, forming, forecast, ranges, today, price, change, vix, clock, progress } = market;
    const { account, orders, exits, marks, track, onPlace, onClose, onCloseAll, canTrade, why } = trading;
    // Break-even levels would crowd the chart, so it shows only the strikes that are open
    const lines = useMemo(() => [...new Set(account?.open.map(position => position.strike) || [])].map(strike => ({ price: strike, label: `Strike ${formatNumber(strike, 0)}`, color: 'var(--accent)' })), [account]);
    return (
        // One column on phones, where the game follows the chart. Two on wide screens.
        <div className="flex flex-col gap-5 xl:grid xl:grid-cols-[1fr_380px] xl:items-start">
            <div className="contents min-w-0 xl:block xl:space-y-5">
                <section className="card order-1 overflow-hidden" aria-label="NIFTY 50">
                    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 pb-2 pt-4 lg:px-5">
                        <div className="flex items-baseline gap-3"><p className="font-display text-3xl font-semibold tabular-nums tracking-tight" data-testid="spot">{formatNumber(price, 2)}</p><Return value={change} className="text-sm" />
                            <p className="text-xs tabular-nums text-muted">{clock}{vix ? `, VIX ${formatNumber(vix, 1)}` : ''}</p></div>
                        {controls}
                    </div>
                    {notice}
                    <CandleChart candles={candles} forming={forming} forecast={forecast} ranges={ranges} today={today} price={price} lines={lines} marks={marks} height={430} />
                    <ForecastBar forecast={forecast} progress={progress} price={price} />
                </section>
                {account && <div className="order-3"><Money account={account} track={track} /></div>}
                {account && <div className="order-5 min-w-0"><Positions account={account} orders={orders} spot={price} exits={exits} onClose={onClose} onCloseAll={onCloseAll} canTrade={canTrade} /></div>}
                {below && <div className="order-6 min-w-0">{below}</div>}
            </div>
            <div className="contents min-w-0 xl:block xl:space-y-5">
                <div className="order-2"><BeatModel game={game.state} canCall={game.canCall} onCall={game.onCall} /></div>
                {options && <div className="order-4 min-w-0"><OptionPanel {...options} spot={price} onPlace={onPlace} canTrade={canTrade} why={why} /></div>}
            </div>
        </div>
    );
};

export default Desk;
