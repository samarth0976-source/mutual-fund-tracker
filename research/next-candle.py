"""
Can the next 5-minute NIFTY 50 candle be predicted? Needs numpy, pandas, scikit-learn and lightgbm.

    python research/next-candle.py candles.json [lib/models/candles.json]

`candles.json` is [[seconds, open, high, low, close]], oldest first. Several kinds of model learn from a
random half of the time and are tested on the other half, for many random halves. With eight years or
more, the halves are made of whole years; with less, of whole weeks. A model is also trained on the first
half and tested on the second, as in real life. The last candle of a day is never used to predict the
first one of the next.
"""
import json
import os
import sys
from multiprocessing import Pool

for name in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS'):  # Each process does one split
    os.environ.setdefault(name, '1')

import lightgbm as lgb
import numpy as np
import pandas as pd
from sklearn.linear_model import LinearRegression, LogisticRegression
from sklearn.metrics import roc_auc_score
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

INDIA = 19800
OPENS, CLOSES = 555, 930  # Minutes after midnight
WARM_UP = 12  # Candles of the day that must be there to guess a direction
SMALL = dict(learning_rate=.03, num_leaves=8, min_child_samples=300, feature_fraction=.6, bagging_fraction=.7, bagging_freq=1, lambda_l2=30, verbose=-1, n_jobs=1, seed=1)
# What the forecast of the size uses. lib/candles.js works these out in the same way.
SIZE_FACTS = ['range1', 'range3', 'range12', 'usual', 'before']


def read(path):
    c = pd.DataFrame([row[:5] for row in json.load(open(path))], columns=['time', 'open', 'high', 'low', 'close']).astype(float)
    c['minute'] = ((c.time + INDIA) % 86400 // 60).astype(int)
    c['day'] = ((c.time + INDIA) // 86400).astype(int)
    c = c[(c.minute >= OPENS) & (c.minute < CLOSES) & (c.minute % 5 == 0) & (c.low > 0) & (c.high >= c.low)].drop_duplicates('time').sort_values('time')
    # From 3 August to 4 December 2026 an auction followed at 3:15 pm. lib/candles.js leaves it out too.
    date = pd.to_datetime(c.time + INDIA, unit='s').dt.strftime('%Y-%m-%d')
    c = c[~(date.between('2026-08-03', '2026-12-04') & (c.minute >= CLOSES - 15))]
    # Prices that stood still when trading was halted
    halted = (c.high == c.low).groupby(c.day).transform('sum') > 5
    c = c[~halted]
    return c[c.groupby('day').time.transform('size') >= 60].reset_index(drop=True)  # Not holidays with a short session


def describe(c):
    """The facts known when a candle closes, and what the next one did. Sizes are in percent."""
    day = c.groupby('day')
    x = pd.DataFrame({'time': c.time, 'day': c.day, 'minute': c.minute})
    move = np.log(c.close / day.close.shift(1)) * 100
    size = np.log(c.high / c.low) * 100
    of_day = lambda values, n, how: getattr(values.groupby(c.day).rolling(n, min_periods=1), how)().reset_index(level=0, drop=True)
    x['range1'], x['range3'], x['range12'] = size, of_day(size, 3, 'mean'), of_day(size, 12, 'mean')
    # The usual size at this time of day, and the size of whole days, from the 20 days before
    table = size.groupby([c.day, c.minute]).first().unstack()
    past = table.rolling(20, min_periods=8).mean().shift(1)
    x['usual'] = [past.at[d, m + 5] if m + 5 in past else np.nan for d, m in zip(c.day, c.minute)]
    x['before'] = c.day.map(table.mean(axis=1).shift(1))
    unit = x.range12
    for n in range(1, 7):
        x[f'move{n}'] = move.groupby(c.day).shift(n - 1) / unit
    x['body'] = (c.close - c.open) / (c.high - c.low + 1e-9)
    x['upper'] = (c.high - c[['open', 'close']].max(axis=1)) / (c.high - c.low + 1e-9)
    x['lower'] = (c[['open', 'close']].min(axis=1) - c.low) / (c.high - c.low + 1e-9)
    x['half_hour'], x['hour'] = [np.log(c.close / day.close.shift(n)) * 100 / unit for n in (6, 12)]
    x['since_open'] = np.log(c.close / day.open.transform('first')) * 100 / unit
    x['from_high'], x['from_low'] = np.log(c.close / day.high.cummax()) * 100 / unit, np.log(c.close / day.low.cummin()) * 100 / unit
    average = lambda n: day.close.transform(lambda v: v.ewm(span=n).mean())
    x['fast'], x['slow'] = [np.log(c.close / average(n)) * 100 / unit for n in (9, 21)]
    gain, loss = move.clip(lower=0), -move.clip(upper=0)
    x['rsi'] = of_day(gain, 12, 'mean') / (of_day(gain, 12, 'mean') + of_day(loss, 12, 'mean') + 1e-9)
    x['gap'] = c.day.map(np.log(day.open.first() / day.close.last().shift(1)) * 100)
    x['clock'] = c.minute
    following = day.time.shift(-1) == c.time + 300
    for name, values in {'next': np.log(day.close.shift(-1) / c.close) * 100, 'next_size': size.groupby(c.day).shift(-1),
                         'next_up': np.log(day.high.shift(-1) / c.close) * 100, 'next_down': np.log(c.close / day.low.shift(-1)) * 100}.items():
        x[name] = values.where(following)
    x['points'] = (day.close.shift(-1) - c.close).where(following)
    x['number'] = day.cumcount()
    return x[x[[*SIZE_FACTS, 'next', 'gap']].notna().all(axis=1)].reset_index(drop=True)


def halves(x, seed):
    """A random half of the years, or of the weeks when there are few years"""
    year = pd.to_datetime(x.time + INDIA, unit='s').dt.year
    full = year.value_counts()[lambda n: n > 10000].index
    block = year.where(year.isin(full)) if len(full) >= 8 else x.day // 7
    names = np.random.default_rng(seed).permutation(np.sort(block.dropna().unique()))
    return block.isin(names[:len(names) // 2]), block.isin(names[len(names) // 2:]), sorted(int(n) for n in names[:len(names) // 2])


DIRECTION_FACTS = ['move1', 'move2', 'move3', 'move4', 'move5', 'move6', 'body', 'upper', 'lower', 'half_hour', 'hour', 'since_open', 'from_high', 'from_low', 'fast', 'slow', 'rsi', 'gap', 'clock', 'range1', 'range12']


# A short list for the guess the app shows, as the long one did hardly better
LEAN_FACTS = ['move1', 'move2', 'move3', 'body', 'upper', 'lower', 'half_hour', 'since_open', 'from_high', 'from_low', 'range1', 'range12', 'clock']


def fit_lean(train):
    return lgb.LGBMClassifier(n_estimators=150, **SMALL).fit(train[LEAN_FACTS], (train.next > 0).astype(int))


def to_trees(model):
    """[fact, limit, tree up to the limit, tree above it], or a number at the end of a branch"""
    def read_node(node):
        if 'leaf_value' in node:
            return round(node['leaf_value'], 6)
        return [node['split_feature'], float(f"{node['threshold']:.8g}"), read_node(node['left_child']), read_node(node['right_child'])]
    return [read_node(tree['tree_structure']) for tree in model.booster_.dump_model()['tree_info']]


def warm(x):
    return x[(x.number >= WARM_UP) & x[DIRECTION_FACTS].notna().all(axis=1)]


def direction_models(train):
    y = (train.next > 0).astype(int)
    facts = train[DIRECTION_FACTS]
    models = {'logistic regression': make_pipeline(StandardScaler(), LogisticRegression(C=.01, max_iter=500)),
              'boosted trees': lgb.LGBMClassifier(n_estimators=150, **SMALL),
              'neural network': make_pipeline(StandardScaler(), MLPClassifier((32, 16), alpha=1., early_stopping=True, max_iter=60, random_state=1))}
    return {name: model.fit(facts, y) for name, model in models.items()}


def score_direction(chance, test, cost=1.5):
    """`cost` is what buying and selling once costs in index points, at the least"""
    up, moved = test.next > 0, test.next != 0
    said = chance > .5
    sure = np.abs(chance - .5) >= np.quantile(np.abs(chance - .5), .9)
    gain = np.where(said, test.points, -test.points)
    return {'right': (said == up)[moved].mean() * 100, 'auc': roc_auc_score(up, chance), 'right_when_sure': (said == up)[moved & sure].mean() * 100,
            'points': gain.mean(), 'points_when_sure': gain[sure].mean(), 'after_costs_when_sure': gain[sure].mean() - cost}


def fit_size(train):
    """The size of the next candle, from sizes so far. In logs, as sizes multiply."""
    model = LinearRegression().fit(np.log(train[SIZE_FACTS] + .005), np.log(train.next_size + .005))
    guess = np.exp(model.predict(np.log(train[SIZE_FACTS] + .005)))
    # How far prices go above and below the last close, in sizes, by how often
    levels = {name: {str(q): float(np.quantile(train[column] / guess, q)) for q in (.1, .25, .5, .75, .9)} for name, column in {'up': 'next_up', 'down': 'next_down', 'close': 'next'}.items()}
    return model, levels


def score_size(fitted, test):
    model, levels = fitted
    guess = np.exp(model.predict(np.log(test[SIZE_FACTS] + .005)))
    error = lambda values: np.abs(values - test.next_size).mean()
    explained = 1 - ((np.log(guess) - np.log(test.next_size + .005)) ** 2).sum() / ((np.log(test.next_size + .005) - np.log(test.next_size + .005).mean()) ** 2).sum()
    close = test.next / guess
    return {'explained': explained * 100, 'better_than_average': (1 - error(guess) / error(test.next_size.mean())) * 100, 'better_than_last': (1 - error(guess) / error(test.range1)) * 100,
            'close_in_band': ((close >= levels['close']['0.1']) & (close <= levels['close']['0.9'])).mean() * 100,
            'high_in_band': (test.next_up / guess <= levels['up']['0.9']).mean() * 100, 'low_in_band': (test.next_down / guess <= levels['down']['0.9']).mean() * 100}


def try_halves(x, seed):
    """Learns from one half and is tested on the other"""
    train, test, chosen = halves(x, seed)
    rows = []
    everything = x[train], x[test]
    train, test = warm(everything[0]), warm(everything[1])
    rows.append({'model': 'in the app', **score_direction(fit_lean(train).predict_proba(test[LEAN_FACTS])[:, 1], test)})
    for name, model in direction_models(train).items():
        rows.append({'model': name, **score_direction(model.predict_proba(test[DIRECTION_FACTS])[:, 1], test)})
    for name, chance in {'always up': np.full(len(test), .51), 'the same as last time': (test.move1 > 0) * .02 + .49, 'the opposite of last time': (test.move1 <= 0) * .02 + .49}.items():
        rows.append({'model': name, **score_direction(chance + np.random.default_rng(seed).normal(0, 1e-6, len(test)), test)})
    return rows, score_size(fit_size(everything[0]), everything[1]), chosen


def try_year(x, year):
    """Learns from all other years and is tested on this one"""
    years = pd.to_datetime(x.time + INDIA, unit='s').dt.year
    test = warm(x[years == year])
    return year, score_direction(fit_lean(warm(x[years != year])).predict_proba(test[LEAN_FACTS])[:, 1], test)


def main():
    c = read(sys.argv[1])
    x = describe(c)
    dates = pd.to_datetime(c.time + INDIA, unit='s')
    print(f'{len(c)} candles on {c.day.nunique()} days, {dates.min():%d %b %Y} to {dates.max():%d %b %Y}. {len(x)} to predict, {(x.next > 0).mean() * 100:.1f}% went up.')
    with Pool() as pool:
        tried = pool.starmap(try_halves, [(x, seed) for seed in range(int(sys.argv[3]) if len(sys.argv) > 3 else 12)], chunksize=1)
        years = dict(pool.starmap(try_year, [(x, int(year)) for year in dates.dt.year.unique()], chunksize=1)) if dates.dt.year.nunique() > 2 else {}
    rows, sizes = [row for found, _, _ in tried for row in found], [size for _, size, _ in tried]
    print('Learnt from, in each try:', [chosen for _, _, chosen in tried])
    table = pd.DataFrame(rows).groupby('model')
    averages, size = table.mean(), pd.DataFrame(sizes)
    print('\nDirection, average of random halves:\n', averages.round(3).to_string())
    print('\nWorst and best half, percent right:\n', table.right.agg(['min', 'max']).round(2).to_string())
    print('\nSize:\n', size.agg(['mean', 'min', 'max']).round(1).to_string())
    print('\nEach year, after learning from all others:\n', pd.DataFrame(years).T.round(3).to_string())
    middle = x.day.quantile(.5)
    first, second = x[x.day <= middle], x[x.day > middle]
    later = {name: score_direction(model.predict_proba(warm(second)[DIRECTION_FACTS])[:, 1], warm(second)) for name, model in direction_models(warm(first)).items()}
    later['in the app'] = score_direction(fit_lean(warm(first)).predict_proba(warm(second)[LEAN_FACTS])[:, 1], warm(second))
    later_size = score_size(fit_size(first), second)
    print('\nFirst half to second half:', json.dumps(later, indent=1, default=lambda v: round(float(v), 3)), later_size)

    if len(sys.argv) < 3 or sys.argv[2] == '-':
        return
    lean, (model, levels) = fit_lean(warm(x)), fit_size(x)
    known = warm(x)
    sure = np.quantile(np.abs(lean.predict_proba(known[LEAN_FACTS])[:, 1] - .5), .9)
    short = lambda values: {k: round(float(v), 2) for k, v in values.items()}
    json.dump({
        'from': f'{dates.min():%Y-%m-%d}', 'to': f'{dates.max():%Y-%m-%d}', 'days': int(c.day.nunique()), 'candles': len(c), 'splits': len(sizes),
        'size': {'facts': SIZE_FACTS, 'weights': [round(float(w), 6) for w in model.coef_], 'start': round(float(model.intercept_), 6), 'levels': levels},
        'lean': {'facts': LEAN_FACTS, 'sure': round(float(sure), 4), 'trees': to_trees(lean)},
        'evidence': {'direction': {name: {**short(row), 'worst': round(table.right.min()[name], 2), 'best': round(table.right.max()[name], 2)} for name, row in averages.iterrows()},
                     'years': {str(year): short(row) for year, row in years.items()},
                     'size': short(size.mean()), 'later': {**{name: short(row) for name, row in later.items()}, 'size': short(later_size)}},
    }, open(sys.argv[2], 'w'), separators=(',', ':'))
    if len(sys.argv) > 4:  # To check lib/candles.js against
        last = x.tail(400)
        last.assign(size_guess=np.exp(model.predict(np.log(last[SIZE_FACTS] + .005))), chance=lean.predict_proba(last[LEAN_FACTS].fillna(0))[:, 1])[['time', 'number', *dict.fromkeys([*SIZE_FACTS, *LEAN_FACTS]), 'size_guess', 'chance']].to_json(sys.argv[4], orient='records')


if __name__ == '__main__':
    main()
