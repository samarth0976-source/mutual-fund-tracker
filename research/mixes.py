"""
Finds how to split money for each answer in the app, and tests it. Needs numpy and pandas.

    python research/mixes.py lib/models/mixes.json

Uses month-end prices since October 2007, so the crash of 2008 counts. Every split of large companies,
mid-sized companies, gold, bonds and cash is tried. Of those that never fell more than someone allows,
and made money in 95% of all past periods of that length, it takes the one with the best usual result
("growth") or the best result in bad times ("steady").

As a test, the same choice is made with prices up to 2016 only, and followed until today.
"""
import json
import re
import sys
import urllib.parse
import urllib.request

import numpy as np
import pandas as pd

KINDS = ['large', 'mid', 'gold', 'bonds', 'cash']
PERIODS = {'months': 6, 'short': 12, 'medium': 36, 'long': 60}
LIMITS = [2, 10, 20, 35, 100]
NIFTY_FUND, LIQUID_FUND, BOND_FUNDS = 100822, 100868, [106227, 101665, 101758]  # Older plans, with higher costs than today's


def get(url):
    return json.load(urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})))


def fund(code):
    navs = {pd.Timestamp(*map(int, reversed(row['date'].split('-')))): float(row['nav']) for row in get(f'https://api.mfapi.in/mf/{code}')['data']}
    navs = pd.Series(navs).sort_index()
    return navs[navs > 0].resample('ME').last().pct_change()


def yahoo(symbol):
    result = get(f'https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(symbol)}?period1=1180000000&period2=2000000000&interval=1d')['chart']['result'][0]
    return pd.Series(result['indicators']['quote'][0]['close'], pd.to_datetime(result['timestamp'], unit='s')).dropna().resample('ME').last()


def mid_caps():
    """The average of all mid cap funds that existed by 2009, also ones that closed later"""
    skip = 'direct|idcw|dividend|bonus|index|etf|large|small|series|institutional|fof|momentum|quality'
    found = [s['schemeCode'] for s in get('https://api.mfapi.in/mf')
             if re.search('mid.?cap|emerging (blue|equit|opp)|growth fund - growth', s['schemeName'], re.I) and 'growth' in s['schemeName'].lower() and not re.search(skip, s['schemeName'], re.I)]
    funds = {}
    for code in found:
        scheme = get(f'https://api.mfapi.in/mf/{code}')
        if scheme['data'] and 'mid cap' in (scheme['meta']['scheme_category'] or '').lower() and int(scheme['data'][-1]['date'][-4:]) <= 2009:
            funds[code] = fund(code)
    funds = pd.DataFrame(funds)
    return funds.where((funds < .6) & (funds > -.5)).mean(axis=1)


def follow(split, changes):
    """Monthly returns of a split that is put back in place once a year"""
    start = np.array(split, float)
    parts, returns = start.copy(), []
    for i, change in enumerate(changes.values):
        before = parts.sum()
        parts = parts * (1 + change)
        returns.append(parts.sum() / before - 1)
        if i % 12 == 11:
            parts = start * parts.sum()
    return np.array(returns)


def describe(returns, months):
    value = np.concatenate([[1], np.cumprod(1 + returns)])
    growth = value[months:] / value[:-months]
    result = growth ** (12 / max(months, 12)) - 1
    percent = lambda x: round(float(x) * 100, 1)
    return {'fall': percent(1 - (value / np.maximum.accumulate(value)).min()), 'positive': percent((growth > 1).mean()), 'worst': percent(result.min()),
            'low': percent(np.quantile(result, .1)), 'middle': percent(np.median(result)), 'high': percent(np.quantile(result, .9))}


def main(output):
    cash = fund(LIQUID_FUND)
    changes = pd.concat({
        'large': fund(NIFTY_FUND), 'mid': mid_caps(), 'gold': (yahoo('GC=F') * yahoo('INR=X')).pct_change() - .008 / 12,
        'bonds': pd.concat([fund(code) for code in BOND_FUNDS], axis=1).mean(axis=1),
        'cash': cash.where(cash < .03).interpolate(),  # Its unit price was changed once
    }, axis=1)[KINDS].loc['2007-10':].iloc[:-1]
    assert not changes.isna().any().any(), 'A month is missing'

    # In steps of 10%, or 5% for gold. At most a quarter in gold, and mid-sized companies never outweigh large ones.
    splits = [(a, b, c, d, 100 - a - b - c - d) for a in range(0, 90, 10) for b in range(0, min(a, 40) + 1, 10) for c in range(0, 26, 5) for d in range(0, 101 - a - b - c, 10)]
    whole = {split: follow(split, changes) for split in splits}
    early = {split: follow(split, changes[:'2016']) for split in splits}

    def choose(options, months, limit, aim):
        fits = {split: facts for split, facts in ((split, describe(returns, months)) for split, returns in options.items()) if facts['fall'] <= limit and facts['positive'] >= 95}
        return max(fits, key=lambda split: (fits[split]['low' if aim == 'steady' else 'middle'], split[4])) if fits else None

    mixes = {}
    for period, months in PERIODS.items():
        for limit in LIMITS:
            for aim in ('steady', 'growth'):
                # Money that may be needed within a year shouldn't take chances
                goal = 'steady' if period == 'months' else aim
                split, old = choose(whole, months, limit, goal), choose(early, months, limit, goal)
                after = describe(follow(old, changes['2017':]), months)
                mixes[f'{period}-{limit}-{aim}'] = {'split': dict(zip(KINDS, split)), **describe(whole[split], months), 'test': {'split': dict(zip(KINDS, old)), **after}}
                print(f'{period:7s}{limit:4d} {aim:7s}{split} {describe(whole[split], months)}\n{"":19s}test {old} {after}')
    tests = [(key, mix['test']) for key, mix in mixes.items()]
    print('Stayed within the limit afterwards:', sum(test['fall'] <= int(key.split('-')[1]) for key, test in tests), 'of', len(tests))
    json.dump({'from': 2007, 'to': int(changes.index[-1].year), 'mixes': mixes}, open(output, 'w'), indent=1)


if __name__ == '__main__':
    main(sys.argv[1])
