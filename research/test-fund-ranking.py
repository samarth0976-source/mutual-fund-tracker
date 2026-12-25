"""
Tests which funds to pick within a type, from the file of download-funds.mjs. Needs numpy and pandas.

    python research/test-fund-ranking.py funds.ndjson

Every quarter since 2016, funds are ranked against others of their type by the last year, the last
three years and how many months they did better, each with equal weight. Closed funds are included.
Prints how the best and worst three of each type did afterwards, next to the average of their type.
"""
import json
import re
import sys

import pandas as pd

TYPES = {
    'shares': ['Large & Mid Cap', 'Large Cap', 'Mid Cap Fund', 'Small Cap', 'Flexi Cap', 'Multi Cap', 'ELSS', 'Value', 'Contra', 'Focused'],
    'mixed': ['Aggressive Hybrid', 'Dynamic Asset', 'Balanced Advantage', 'Equity Savings', 'Conservative Hybrid', 'Multi Asset'],
    'bonds': ['Ultra Short', 'Short Duration', 'Corporate Bond', 'Banking and PSU', 'Low Duration', 'Gilt', 'Medium Duration', 'Money Market', 'Liquid', 'Arbitrage', 'Dynamic Bond', 'Floater'],
}
month = lambda text: int(text[:4]) * 12 + int(text[5:]) - 1

navs, types = {}, {}
for line in open(sys.argv[1]):
    fund = json.loads(line)
    kind = next((t for group in TYPES.values() for t in group if t in (fund['cat'] or '')), None)
    if not kind or re.search('fof|fund of fund', fund['name'], re.I):
        continue
    nav = pd.Series({month(k): v for k, v in fund['m'].items()}).sort_index()
    change = nav.pct_change()
    if len(nav) >= 20 and change.max() < .6 and change.min() > -.5:
        navs[fund['code']], types[fund['code']] = nav, kind
navs, types = pd.DataFrame(navs).sort_index().iloc[:-1], pd.Series(types)
change = navs.pct_change(fill_method=None)
ahead = change.copy()
for kind in types.unique():
    members = types.index[types == kind]
    ahead[members] = change[members].sub(change[members].mean(axis=1), axis=0)

rows = []
for i in range(37, len(navs) - 12, 3):
    if navs.index[i] < 2016 * 12:
        continue
    alive = navs.columns[navs.iloc[i - 36:i + 1].notna().all()]
    x = pd.DataFrame({'year': ahead[alive].iloc[i - 11:i + 1].sum(), 'three': ahead[alive].iloc[i - 35:i + 1].sum(), 'steady': (ahead[alive].iloc[i - 35:i + 1] > 0).mean()})
    for held in (12, 36):
        if i + held < len(navs):
            x[f'next{held}'] = (1 + change[alive].iloc[i + 1:i + held + 1].fillna(0)).prod() ** (12 / held) - 1
    rows.append(x.assign(t=i, type=types[alive]))
data = pd.concat(rows, ignore_index=True)
data = data[data.groupby(['t', 'type']).year.transform('size') >= 8]
by = [data.t, data.type]
data['score'] = sum(data[c].groupby(by).rank(pct=True) for c in ('year', 'three', 'steady'))
best = data.score.groupby(by).rank(ascending=False, method='first') <= 3
worst = data.score.groupby(by).rank(method='first') <= 3
for group, members in TYPES.items():
    for held in (12, 36):
        result = data[f'next{held}']
        extra, position = result - result.groupby(by).transform('mean'), result.groupby(by).rank(pct=True)
        for label, picks in (('best', best), ('worst', worst)):
            rows = picks & data.type.isin(members) & result.notna()
            print(f'{group:7s} next {held // 12} year(s), {label:5s} three: beat most of their type {(position[rows] > .5).mean() * 100:.0f}%, extra a year {extra[rows].mean() * 100:+.2f}, cases {rows.sum()}')
