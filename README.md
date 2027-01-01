# FundX

Track Indian mutual funds, stocks, ETFs and IPOs, and your own investments in them.

- **Portfolio:** SIPs, purchases and sales with live value, XIRR and a comparison with the NIFTY 50. Mutual funds can be
  imported from a CAMS or KFintech statement (CAS), which is read in the browser and never uploaded. SIP payments and share
  splits are filled in from real prices. Pro adds an X-ray of the companies, costs and overlap inside your funds.
- **What to buy:** a plan with exact amounts for someone's time, risk and aim, that takes their portfolio into account. Funds
  ranked within their type, 500 shares rated Buy, Hold or Avoid with a target and stop-loss, and a verdict on open IPOs.
  Every rule was tested on years it hadn't seen, and what it suggests is recorded every week for everyone to check.
- **Trade lab:** NIFTY 50 options with play money. Live through real past days candle by candle, or through 15 famous ones, with a tested forecast of how
  big the next 5-minute candle will be, and a game against the model. The live market has the same forecast, and every one is
  saved before its candle for a public record. Live practice is off unless `LIVE_PRACTICE` is set.
  A coach looks at someone's trades for habits that cost money, such as big losses and small wins, and keeps the history with
  their account.
- **Funds:** filters, charts, risk ratios, rolling and monthly returns, holdings, and up to four funds side by side.
- **Stocks and ETFs:** market map, ready-made screens, key ratios, results, shareholding and similar companies.
- **IPOs:** dates, price band, smallest amount, results, strengths and risks.
- **Tools:** SIP, lump sum, goal and withdrawal calculators, and a time machine that uses real past prices.
- **Alerts:** in the app and as notifications when a target or stop-loss is reached, something someone owns or watches is
  rated Avoid, or an open IPO becomes Apply.
- Market pages, the finder, the Trade lab and the tools are open to visitors. An account is needed for a portfolio, watchlists and price plans.
- Search everything with Ctrl K. Light, dark and phone layouts. Can be installed as an app.

## Run it

Needs Node.js 22 or newer.

```bash
npm install
cp .env.example .env   # then fill in at least MONGODB_URI or JWT_SECRET
```

```bash
npm start              # backend on http://localhost:3001
npm run dev            # website on http://localhost:5173 (in a second terminal)
```

Or build the website once and let the backend serve both on port 3001:

```bash
npm run build && npm start
```

Every setting is explained in [.env.example](.env.example).

## Test it

```bash
npm run lint
npm test
```

Tests need no network. To also test MongoDB storage, point `MONGODB_TEST_URI` at an empty throwaway database.

## Deploy it

- **Backend (Render):** build `npm install`, start `npm start`, health check `/health`. Set `MONGODB_URI`, `JWT_SECRET`,
  `CASHFREE_APP_ID`, `CASHFREE_SECRET` and, for AI analysis, `GEMINI_API_KEY`. The `Dockerfile` also works.
- **Website (Vercel):** build `npm run build`, output `dist`. Set `VITE_BACKEND_URL` to the backend's address.

Render's free plan sleeps after 15 minutes without visits. `vercel.json` therefore calls `api/wake.js` every hour from
7:30 am on weekdays, and twice in the afternoon of every day. In between, the backend visits itself every 10 minutes until
45 minutes after trading, but not on holidays. That takes about 190 of the 750 free hours a month. While awake it checks
for alerts, forecasts each NIFTY candle, and saves real option prices. Change the address in `api/wake.js` if yours is
different.

`GET /api/status` on the backend shows which parts are set up. `/sitemap.xml` lists every public page for search engines.
`vercel.json` passes it on to the backend, so change the address there and in `public/robots.txt` if yours is different.

## Train the suggestions again

Once or twice a year, with Python 3.12 or newer and `pip install numpy pandas lightgbm`:

```bash
node research/download-shares.mjs data
python research/train-shares.py data lib/models/shares.json last-week.json
node research/check-score.mjs data last-week.json
python research/mixes.py lib/models/mixes.json
```

The third command checks that the app gives the same answers as the training script. Read the printed results before you
publish a new model: Buy should have done better than Avoid in both periods.

The Trade lab's forecast comes from 5-minute candles, as `[[seconds, open, high, low, close]]`, oldest first:

```bash
pip install scikit-learn
python research/next-candle.py candles.json lib/models/candles.json
```

It learns from five random years and is tested on the other five, 20 times. The size of a candle can be predicted well. The
direction barely can (52% right, where a coin gets 50%), which is far too little to pay for the costs. The page "Can it be
predicted?" shows the results as they are. The candles used, from April 2017 to December 2026, came from
[technovusin/nifty50-historical-data](https://github.com/technovusin/nifty50-historical-data) (MIT), joined to 5 minutes.

The famous days are described in `src/data/famous-days.js`. After a change there, collect their candles again from the same
file. The second file, with the India VIX in the same form, is only for days of which every 5 minutes are known:

```bash
node research/famous-days.mjs candles.json vix.json
```

## How it is organised

| Folder | Contents |
| --- | --- |
| `server.js` | Starts the backend and connects the parts |
| `api/` | The function Vercel calls to wake the backend |
| `routes/` | Accounts, portfolio, watchlists, payments and market data endpoints |
| `lib/` | Data sources, cache, portfolio calculations, account storage, payments, AI |
| `models/` | MongoDB collections |
| `research/` | Scripts that train and test what the app suggests. They write `lib/models/`, and `lib/evidence.js` by hand |
| `src/` | Website (React) |
| `test/` | Automated tests |

`node manage_users.js` lists and edits users and shows contact messages.

## Where the data comes from

| Data | Source |
| --- | --- |
| Fund list, returns, ratings, risk, holdings | Groww |
| Fund NAV history, ISINs | MFAPI |
| Indices, ETFs, stock prices and ratios | TradingView (up to 15 minutes delayed). Groww steps in for indices |
| Company results, shareholding, business summary | Groww |
| Stock and NIFTY 50 price history | Yahoo Finance, then Groww |
| NIFTY 50 candles, option prices, India VIX | Groww. Option prices of past days are the real ones since the end of 2026, saved every 5 minutes. Older ones are worked out from the index and the VIX |
| IPOs | Groww |
| News | Groww |

These are public but mostly unofficial, so any of them can change. When one fails, the app shows the last good data with
its time, or says the data isn't available. It never fills gaps with made-up values.
