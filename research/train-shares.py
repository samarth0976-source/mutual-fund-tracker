"""
Trains the share model and tests it honestly. Needs numpy, pandas and lightgbm.

    python research/train-shares.py data lib/models/shares.json

Every four weeks since 2018, the 500 most traded shares worth over 1,500 crore rupees are described
by the facts below, using only results that were already public. Each year from 2020 is predicted by
a model trained on earlier years alone. The score combines three views with equal weight: how strong
the price has been, how cheap the company is, and what the model expects.

Shares that were delisted since aren't in the data, so every return looks better than it was. Compare
groups with each other, not with a bank account. lib/score.js computes the same facts for today.
"""
import json
import sys

import lightgbm as lgb
import numpy as np
import pandas as pd

WEEK, DAY = 604800, 86400
UNIVERSE, MIN_CAP, MIN_PRICE, STEP = 500, 1.5e10, 15, 4
HORIZONS = {'months': 13, 'year': 52}

# Each fact, and the direction in which the model may use it (0: it may decide)
FACTS = {
    'm12_1': 1, 'm6_1': 1, 'r52': 1, 'high52': 1, 'resid': 1, 'ma40': 1, 'consist': 0, 'r4': 0, 'volu': 0, 'beta': 0, 'vol52': 0, 'down': 0, 'mcap': 0,
    'ey': 1, 'sy': 1, 'fcf_y': 1, 'ebitda_y': 1, 'sue': 1, 'ni_chg': 1, 'ni_ttm_chg': 1, 'gr_q': 1, 'gr_t': 1, 'margin_chg': 1, 'accel': 1,
    'dy': 0, 'roa': 0, 'gp_a': 0, 'debt_a': -1, 'asset_gr': -1, 'sec_mom': 1,
}
STRENGTH, VALUE = ['m12_1', 'm6_1', 'resid'], ['ey', 'sy', 'fcf_y', 'ebitda_y']
TREES = dict(n_estimators=200, learning_rate=.03, num_leaves=8, min_child_samples=500, feature_fraction=.4, bagging_fraction=.6,
             bagging_freq=1, lambda_l2=50, verbose=-1, n_jobs=4, deterministic=True, force_row_wise=True)


def read(folder):
    results = {r['name']: r for r in map(json.loads, open(f'{folder}/results.ndjson'))}
    columns = [{}, {}, {}]
    for line in open(f'{folder}/prices.ndjson'):
        row = json.loads(line)
        if row['s'] not in results:
            continue
        weeks = [(w[0] + 3 * DAY) // WEEK for w in row['w']]
        for column, values in zip(columns, ([w[1] for w in row['w']], [w[2] or w[1] for w in row['w']], [w[3] or 0 for w in row['w']])):
            column[row['s']] = pd.Series(values, weeks, dtype=float).groupby(level=0).last()
    price, total, volume = [pd.DataFrame(c).sort_index() for c in columns]
    span = range(price.index[0], price.index[-1])  # The last week may not be over
    price, total, volume = [x.reindex(span) for x in (price, total, volume)]
    nifty = pd.Series({(w[0] + 3 * DAY) // WEEK: w[1] for w in json.load(open(f'{folder}/nifty.json'))}).reindex(span).ffill()
    return results, price.ffill(limit=2), total.ffill(limit=2), volume, nifty


def past(values, skip, length):
    values = (values or [])[skip:length]
    return np.array([np.nan if v is None else v for v in values] + [np.nan] * (length - len(values)), float)


def periods_since(end, day, wait, length):
    """How many of the latest results were not public yet on `day`"""
    return max(0, int(np.ceil((end + wait * DAY - day) / (length * DAY)))) if end else 0


def ratio(a, b):
    return a / b if b else np.nan


def company_facts(r, day, cap, price):
    facts = {}
    if r['fiscal_period_end_fq']:
        k = periods_since(r['fiscal_period_end_fq'], day, 60, 91.31)
        sales, profit, ebitda = (past(r[f'{c}_fq_h'], k, 32) for c in ('total_revenue', 'net_income', 'ebitda'))
        if np.isfinite(profit[:8]).all() and np.isfinite(sales[:8]).all():
            t0, t1, s0, s1 = profit[:4].sum(), profit[4:8].sum(), sales[:4].sum(), sales[4:8].sum()
            facts.update(ey=t0 / cap, sy=s0 / cap, gr_q=ratio(sales[0] - sales[4], abs(sales[4])), gr_t=ratio(s0 - s1, abs(s1)),
                         ni_chg=(profit[0] - profit[4]) / cap, ni_ttm_chg=(t0 - t1) / cap, loss=float((profit[:4] < 0).sum()),
                         margin_chg=t0 / s0 - t1 / s1 if s0 and s1 else np.nan,
                         accel=ratio(sales[0] - sales[4], abs(sales[4])) - ratio(sales[1] - sales[5], abs(sales[5])))
            changes = (profit[:-4] - profit[4:])[:8]
            known = changes[np.isfinite(changes)]
            if len(known) >= 6:
                facts['sue'] = changes[0] / (known.std() + 1e-9)
            if np.isfinite(ebitda[:4]).all():
                facts['ebitda_y'] = ebitda[:4].sum() / cap
    if r['fiscal_period_end_fy']:
        k = periods_since(r['fiscal_period_end_fy'], day, 75, 365.25)
        assets, profit, debt, cash, gross, dividend = (past(r[f'{c}_fy_h'], k, 20) for c in (
            'total_assets', 'net_income', 'total_debt', 'free_cash_flow', 'gross_profit', 'dps_common_stock_prim_issue'))
        if assets[0] and np.isfinite(assets[0]):
            facts.update(roa=profit[0] / assets[0], debt_a=debt[0] / assets[0], gp_a=gross[0] / assets[0], fcf_y=cash[0] / cap,
                         asset_gr=ratio(assets[0], assets[1]) - 1, dy=dividend[0] / price)
    return facts


def share_count(r, day):
    """Shares at the time against today, from profit and profit per share. New shares make old company values look too high."""
    today = r['total_shares_outstanding_current']
    if not today or not r['fiscal_period_end_fq']:
        return 1.
    k = periods_since(r['fiscal_period_end_fq'], day, 60, 91.31)
    profit, each = past(r['net_income_fq_h'], k, 32)[:4], past(r['earnings_per_share_diluted_fq_h'], k, 32)[:4]
    counts = [p / e for p, e in zip(profit, each) if np.isfinite(p) and np.isfinite(e) and abs(e) > .05]
    share = np.median(counts) / today if len(counts) > 1 else 1.
    return share if .15 < share < 1.25 else 1.


def describe(results, price, total, volume, i):
    """The facts for one week. The columns are described in lib/score.js."""
    day = int(price.index[i]) * WEEK + 2 * DAY
    traded = (price * volume).iloc[i - 25:i + 1].median()
    names = price.columns[(price.iloc[i] >= MIN_PRICE) & price.iloc[i - 52].notna()]
    cap = pd.Series({s: (results[s]['market_cap_basic'] or np.nan) * price[s].iloc[i] / price[s].iloc[-1] * share_count(results[s], day) for s in names})
    changes = total.iloc[i - 52:i + 1][names].pct_change(fill_method=None).iloc[1:]
    changes = changes.where((changes < 1) & (changes > -.6))
    names = names[(cap > MIN_CAP) & (changes.notna().sum() >= 48)]
    names = traded[names].nlargest(UNIVERSE).index
    r, a, p, cap = changes[names], total[names], price[names], cap[names]
    now, market = a.iloc[i], r.mean(axis=1)
    x = pd.DataFrame(index=names)
    x['m12_1'], x['m6_1'] = a.iloc[i - 4] / a.iloc[i - 52] - 1, a.iloc[i - 4] / a.iloc[i - 26] - 1
    x['r52'], x['r4'] = now / a.iloc[i - 52] - 1, now / a.iloc[i - 4] - 1
    x['high52'], x['ma40'] = p.iloc[i] / p.iloc[i - 51:i + 1].max(), now / a.iloc[i - 39:i + 1].mean() - 1
    x['vol52'], x['down'], x['consist'] = r.std(), np.sqrt((r.clip(upper=0) ** 2).mean()), (r > 0).sum() / r.notna().sum()
    money = p * volume[names]
    x['volu'] = np.log((money.iloc[i - 3:i + 1].mean() + 1) / (money.iloc[i - 25:i + 1].mean() + 1))
    x['beta'] = r.apply(lambda c: c.cov(market)) / market.var()
    own = r.sub(np.outer(market, x.beta))
    x['resid'] = own.iloc[:-4].sum() / (own.std() + 1e-9)
    x['mcap'] = np.log(cap)
    x = x.join(pd.DataFrame({s: company_facts(results[s], day, cap[s], p[s].iloc[i]) for s in names}).T)
    x['sector'] = [results[s]['sector'] or '?' for s in names]
    x['sec_mom'] = x.groupby('sector').m6_1.transform('mean')
    return x


def rank(values, by):
    return values.groupby(by).rank(pct=True)


def trees(x, y, seed):
    return lgb.LGBMRegressor(**TREES, seed=seed, monotone_constraints=[FACTS[c] for c in x.columns]).fit(x, y)


def summarize(group, everyone, nifty):
    """Averages over dates, as percentages, so that every date counts the same"""
    by = lambda values: values.groupby(group.t).mean().mean() * 100
    base, middle = everyone.groupby('t').result.mean(), everyone.groupby('t').result.median()
    return {
        'cases': len(group), 'average': by(group.result), 'extra': by(group.result - group.t.map(base)), 'overNifty': by(group.result - group.t.map(nifty)),
        'middle': group.groupby('t').result.median().mean() * 100, 'beat': by((group.result > group.t.map(middle)).astype(float)),
        'rose': by((group.result > 0).astype(float)), 'fellHard': by((group.result < -.2).astype(float)),
    }


def dump(model):
    """Each tree as [fact, limit, missing goes left, left, right], or a number at the end"""
    names = model.booster_.feature_name()

    def walk(node):
        if 'leaf_value' in node:
            return round(node['leaf_value'], 7)
        return [names[node['split_feature']], round(node['threshold'], 9), int(node['default_left']), walk(node['left_child']), walk(node['right_child'])]
    return [walk(tree['tree_structure']) for tree in model.booster_.dump_model()['tree_info']]


def main(folder, output):
    results, price, total, volume, nifty = read(folder)
    rows = []
    for i in range(56, len(price), STEP):
        x = describe(results, price, total, volume, i)
        for name, held in HORIZONS.items():
            x[name] = np.nan
            if i + held < len(price):
                later = total[x.index].iloc[i + 1:i + held + 1].ffill()
                growth = later.iloc[-1] / total[x.index].iloc[i] - 1
                x[name] = growth.where((growth > -.97) & (growth < 8))
        rows.append(x.assign(t=i, calendar=pd.Timestamp(int(price.index[i]) * WEEK, unit='s').year).reset_index(names='share'))
    data = pd.concat(rows, ignore_index=True)
    ranks = data.groupby('t')[list(FACTS)].rank(pct=True)
    known = ranks.fillna(.5)
    strength, value = (rank(known[c].mean(axis=1), data.t) for c in (STRENGTH, VALUE))
    safe = ~(data.ey <= 0) & ~(data.loss > 1) & (rank(data.vol52, data.t) <= .7)

    model = {'trained': str(pd.Timestamp(int(price.index[-1]) * WEEK, unit='s').date()), 'horizons': {}}
    for name, held in HORIZONS.items():
        result = data[name]
        spread = result.groupby(data.t).transform('std')
        goal = (result - result.groupby(data.t).transform('mean')).clip(-.6, 1) / spread
        expected = pd.Series(np.nan, data.index)
        for year in range(2020, data.calendar.max() + 1):
            test = data.calendar == year
            learn = (data.t + held < data.t[test].min()) & goal.notna()
            if data.t[learn].nunique() >= 12:
                expected[test] = sum(trees(ranks[learn], goal[learn], seed).predict(ranks[test]) for seed in range(3))
        score = rank(strength + value + rank(expected, data.t), data.t)
        tested = data.assign(result=result, score=score)[expected.notna() & result.notna()]
        good = safe[tested.index]
        market = pd.Series({t: nifty.iloc[t + held] / nifty.iloc[t] - 1 for t in tested.t.unique()})
        groups = {'buy': tested[(tested.score > .8) & good], 'hold': tested[tested.score.between(.2, .8, inclusive='right') | ((tested.score > .8) & ~good)], 'avoid': tested[tested.score <= .2]}
        evidence = {'from': int(tested.calendar.min()), 'to': int(tested.calendar.max()), 'everyone': summarize(tested, tested, market)}
        for group, members in groups.items():
            evidence[group] = summarize(members, tested, market)
            evidence[group]['periods'] = {label: {k: v for k, v in summarize(members[members.calendar.between(*years)], tested[tested.calendar.between(*years)], market).items()}
                                          for label, years in {'2020-2023': (2020, 2023), '2024-2026': (2024, 2026)}.items()}

        # Where the price went after a "buy", measured in this share's own usual move over the period
        buys = groups['buy']
        paths = np.array([total[s].iloc[t + 1:t + held + 1].ffill().values / total[s].iloc[t] for t, s in zip(buys.t, buys.share)])
        move = (buys.vol52 * np.sqrt(held)).values
        up, down = paths >= (1 + move)[:, None], paths <= (1 - .75 * move)[:, None]
        first = lambda hit: np.where(hit.any(1), hit.argmax(1), held)
        reached, stopped = first(up), first(down)
        row = np.arange(len(paths))
        end = paths[:, -1] - 1
        at_target = np.where(up.any(1), paths[row, np.minimum(reached, held - 1)] - 1, end)
        at_stop = np.where(down.any(1), paths[row, np.minimum(stopped, held - 1)] - 1, end)
        evidence['levels'] = {
            'target': 1, 'stop': .75, 'reachedTarget': up.any(1).mean() * 100, 'reachedStop': down.any(1).mean() * 100,
            'low': np.quantile(end / move, .1), 'middle': np.quantile(end / move, .5), 'high': np.quantile(end / move, .9),
            'held': end.mean() * 100, 'soldAtTarget': at_target.mean() * 100, 'soldAtStop': at_stop.mean() * 100,
        }
        everything = goal.notna()
        model['horizons'][name] = {'weeks': held, 'evidence': json.loads(json.dumps(evidence), parse_float=lambda v: round(float(v), 2)),
                                   'trees': [tree for seed in range(3) for tree in dump(trees(ranks[everything], goal[everything], seed))]}
        print(name, json.dumps(model['horizons'][name]['evidence'], indent=1))
    json.dump(model, open(output, 'w'), separators=(',', ':'))

    # For test/score.test.js: the last week, to check that lib/score.js gets the same answer
    if len(sys.argv) > 3:
        last = data.t == data.t.max()
        full = {n: sum(trees(ranks[data[n].notna()], ((data[n] - data[n].groupby(data.t).transform('mean')).clip(-.6, 1) / data[n].groupby(data.t).transform('std'))[data[n].notna()], s).predict(ranks[last]) for s in range(3)) for n in HORIZONS}
        out = data[last].assign(**{f'model_{n}': v for n, v in full.items()}, strength=strength[last], value=value[last], week=int(price.index[data.t.max()]))
        out.to_json(sys.argv[3], orient='records')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
