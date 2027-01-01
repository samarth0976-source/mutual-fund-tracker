import { keyOf, START_MONEY } from '../../lib/desk.js';

/*
 * What someone's practice says about how they trade. A session is described in src/utils/replay.js.
 * A trade is everything that was opened with one tap, until it was closed again.
 */

const round = (value) => Math.round(value * 100) / 100 + 0; // Never -0
const sum = (items, of) => items.reduce((total, item) => total + of(item), 0);
const mean = (items, of) => (items.length ? sum(items, of) / items.length : 0);

/** The trades in a list of orders that leaves nothing open. `flows` are their orders, or parts of them. */
export const findTrades = (orders) => {
    const open = new Map(); // By option: { trade, units }
    const trades = new Map();
    for (const order of orders) {
        const key = keyOf(order);
        const option = { kind: order.kind, strike: order.strike, expiry: order.expiry };
        const direction = order.side === 'buy' ? 1 : -1;
        let left = order.units;
        while (left > 0) {
            let position = open.get(key);
            if (!position?.units) {
                // Selling more than one had closes one trade and opens another
                const id = `${order.batch}:${left === order.units ? '' : key}`;
                if (!trades.has(id)) trades.set(id, { legs: [], flows: [], stop: false, target: false });
                position = { trade: trades.get(id), units: 0 };
                open.set(key, position);
            }
            const { trade } = position;
            const isMore = position.units === 0 || Math.sign(position.units) === direction;
            const units = isMore ? left : Math.min(left, Math.abs(position.units));
            if (isMore) {
                const leg = trade.legs.find(item => item.key === key);
                if (leg) leg.units += units;
                else trade.legs.push({ key, side: order.side, kind: order.kind, strike: order.strike, units });
                trade.stop ||= Boolean(order.stop);
                trade.target ||= Boolean(order.target);
            }
            trade.flows.push({ option, change: units * direction, price: order.price, charges: (order.charges * units) / order.units, time: order.time, isMore, reason: order.reason || 'you' });
            position.units += units * direction;
            left -= units;
        }
    }
    return [...trades.values()].map(({ legs, flows, stop, target }) => {
        const charges = sum(flows, flow => flow.charges);
        return {
            legs: legs.map(({ side, kind, strike, units }) => ({ side, kind, strike, units })), flows, stop, target, charges: round(charges),
            paid: round(sum(flows.filter(flow => flow.isMore), flow => flow.change * flow.price)), // Less than zero when it brought money in
            gain: round(-sum(flows, flow => flow.change * flow.price) - charges), reason: flows.at(-1).reason
        };
    });
};

const NAMES = { CE: 'call', PE: 'put' };
/** "Bought 25,300 call", or "3 options together" */
export const nameTrade = ({ legs }) => (legs.length > 1 ? `${legs.length} options together` : `${legs[0].side === 'buy' ? 'Bought' : 'Sold'} ${legs[0].strike.toLocaleString('en-IN')} ${NAMES[legs[0].kind]}`);

const isSingle = ({ legs }) => legs.length === 1;
/** Whether it could lose without limit: more calls or puts sold than bought */
export const isOpenEnded = ({ legs }) => ['CE', 'PE'].some(kind => sum(legs.filter(leg => leg.kind === kind), leg => (leg.side === 'buy' ? leg.units : -leg.units)) < 0);
const wasAhead = (trade) => trade.gain < 0 && trade.peak >= Math.max(300, Math.abs(trade.paid) * 0.1);

export const ENOUGH = 5; // Trades before the coach says anything
export const PLENTY = 30; // Trades before luck matters less

/** The numbers over all sessions */
export const summarize = (sessions) => {
    const trades = sessions.flatMap(session => session.trades || []);
    const [wins, losses] = [trades.filter(trade => trade.gain > 0), trades.filter(trade => trade.gain <= 0)];
    const [averageWin, averageLoss] = [mean(wins, trade => trade.gain), -mean(losses, trade => trade.gain)];
    return {
        days: sessions.length, gain: round(sum(sessions, session => session.gain)), charges: round(sum(sessions, session => session.charges || 0)),
        trades: trades.length, wins: wins.length, losses: losses.length, averageWin, averageLoss,
        right: trades.length ? (wins.length / trades.length) * 100 : null,
        needed: wins.length && losses.length ? (averageLoss / (averageWin + averageLoss)) * 100 : null, // How often one has to be right to come out even
        calls: { right: sum(sessions, session => session.calls?.right || 0), total: sum(sessions, session => session.calls?.total || 0) }
    };
};

const rupees = (value) => `₹${Math.round(Math.abs(value)).toLocaleString('en-IN')}`;
const times = (count) => (count === 1 ? 'once' : count === 2 ? 'twice' : `${count} times`);

/**
 * Habits that show in the trades, the most important first: { id, isGood, title, text }. Each needs
 * enough trades of its kind before it is mentioned.
 */
export const findHabits = (sessions) => {
    const trades = sessions.flatMap(session => session.trades || []);
    if (trades.length < ENOUGH) return [];
    const { wins, losses, averageWin, averageLoss, needed, right, charges, gain } = summarize(sessions);
    const found = [];
    const add = (weight, id, isGood, title, text) => found.push({ weight, id, isGood, title, text });

    const risky = trades.filter(isOpenEnded);
    if (risky.length) add(100, 'open-ended', false, 'You sold options without protection', `${risky.length === 1 ? 'One trade' : `${risky.length} trades`} could have lost without any limit. Buying an option further away caps the loss. The ready-made trades "Small rise", "Small fall" and "Hardly any move" do that for you.`);

    if (wins >= 3 && losses >= 3) {
        if (averageLoss > averageWin * 1.25) add(90, 'small-wins', false, 'Your losses are bigger than your wins', `You win ${rupees(averageWin)} on average and lose ${rupees(averageLoss)}. To come out even, you would have to be right ${Math.round(needed)}% of the time. You are right ${Math.round(right)}% of the time.`);
        else if (averageWin > averageLoss * 1.25) add(50, 'big-wins', true, 'Your wins are bigger than your losses', `You win ${rupees(averageWin)} on average and lose ${rupees(averageLoss)}. So being right ${Math.round(needed)}% of the time is enough, and you are right ${Math.round(right)}% of the time.`);
    }

    const turned = trades.filter(wasAhead);
    if (turned.length >= 2) add(80, 'turned', false, 'You let gains turn into losses', `${turned.length} trades were ahead by ${rupees(mean(turned, trade => trade.peak))} on average at their best, and still ended with a loss. They cost you ${rupees(sum(turned, trade => trade.gain))} in all. A target when you open the trade would have taken some of that.`);

    const singles = trades.filter(isSingle);
    if (singles.length >= ENOUGH) {
        const [without, guarded] = [singles.filter(trade => !trade.stop), singles.filter(trade => trade.stop)];
        const lost = (items) => items.filter(trade => trade.gain < 0);
        if (without.length / singles.length > 0.5) {
            const compared = lost(without).length >= 3 && lost(guarded).length >= 3 ? ` Without one you lost ${rupees(mean(lost(without), trade => trade.gain))} on average when you were wrong, and with one ${rupees(mean(lost(guarded), trade => trade.gain))}.` : ' Decide how much you can lose before you open a trade, not while it is losing.';
            add(70, 'no-stop', false, 'You often trade without a stop-loss', `${without.length} of ${singles.length} single options had none.${compared}`);
        } else if (without.length / singles.length <= 0.25) add(40, 'stop', true, 'You decide early when to give up', `${guarded.length} of ${singles.length} single options had a stop-loss from the start.`);
    }

    const [won, missed] = [trades.filter(trade => trade.gain > 0), trades.filter(trade => trade.gain < 0)];
    const [winTime, lossTime] = [mean(won, trade => trade.closed - trade.opened), mean(missed, trade => trade.closed - trade.opened)];
    if (won.length >= 3 && missed.length >= 3 && lossTime > winTime * 1.5 && lossTime - winTime > 10) add(65, 'holding', false, 'You hold on to losses', `Trades that lose stay open for ${Math.round(lossTime)} minutes on average, and trades that win for only ${Math.round(winTime)}. Most people do this: they hope for losses to come back, and fear for gains.`);

    // Opened within ten minutes after a loss, in the same session
    const rushed = sessions.flatMap(({ trades: own = [] }) => own.filter(trade => own.some(other => other !== trade && other.gain < 0 && trade.opened >= other.closed && trade.opened - other.closed <= 10)));
    if (rushed.length >= 3 && sum(rushed, trade => trade.gain) < 0) add(60, 'rushed', false, 'You trade again right after a loss', `${times(rushed.length).replace(/^./, letter => letter.toUpperCase())} you opened a new trade within ten minutes of losing one. Together those lost ${rupees(sum(rushed, trade => trade.gain))}. A short walk costs nothing.`);

    const big = trades.filter(trade => trade.paid > START_MONEY * 0.25);
    if (big.length) add(55, 'big', false, 'Some of your bets are very big', `${times(big.length).replace(/^./, letter => letter.toUpperCase())} you put more than a quarter of your money on one idea. With options, all of it can be gone in a day.`);

    const before = gain + charges;
    if (before > 0 && charges > before * 0.25) add(75, 'charges', false, gain < 0 ? 'Charges turned your gain into a loss' : 'Charges take a large part of your gains', `Before charges you were ${rupees(before)} ahead. Charges and tax took ${rupees(charges)} of it. Fewer trades would keep more.`);

    const left = trades.filter(trade => trade.reason === 'end of the day');
    if (left.length / trades.length > 0.6) add(45, 'no-plan', false, 'You seldom decide when to get out', `${left.length} of ${trades.length} trades were open until the day ended and closed them. Plan the way out together with the way in.`);

    return found.sort((a, b) => a.isGood - b.isGood || b.weight - a.weight).map(({ weight: _, ...habit }) => habit);
};

/** Up to three remarks about one finished day */
export const reviewDay = ({ trades, charges, gain }) => {
    if (!trades.length) return [];
    const sorted = [...trades].sort((a, b) => b.gain - a.gain);
    const [best, worst] = [sorted[0], sorted.at(-1)];
    const remarks = [];
    if (best.gain > 0 && trades.length > 1) remarks.push({ isGood: true, text: `Your best trade: ${nameTrade(best)}, ${rupees(best.gain)} won.` });
    if (worst.gain < 0) {
        const why = wasAhead(worst) ? ` It was ${rupees(worst.peak)} ahead at one point.` : isSingle(worst) && !worst.stop ? ' It had no stop-loss.' : '';
        remarks.push({ isGood: false, text: `Your worst trade: ${nameTrade(worst)}, ${rupees(worst.gain)} lost.${why}` });
    }
    if (trades.some(isOpenEnded)) remarks.push({ isGood: false, text: 'You sold options without protection, which can lose without any limit.' });
    else if (gain + charges > 0 && gain < 0) remarks.push({ isGood: false, text: `Before charges the day was a gain. They took ${rupees(charges)}.` });
    else if (trades.length === 1 && best.gain > 0 && best.reason === 'target') remarks.push({ isGood: true, text: 'You set a target, and it was reached. That is a plan that worked.' });
    return remarks.slice(0, 3);
};
