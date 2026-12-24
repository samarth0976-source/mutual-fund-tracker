# FundX

Track Indian mutual funds, ETFs, stocks and IPOs: returns, ratings, risk, holdings, price charts and watchlists.

## Run it

Needs Node.js 20.19 or newer.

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

`GET /api/status` on the backend shows which parts are set up.

## How it is organised

| Folder | Contents |
| --- | --- |
| `server.js` | Starts the backend and connects the parts |
| `routes/` | Accounts, watchlists, payments and market data endpoints |
| `lib/` | Data sources, cache, account storage, payments, AI |
| `models/` | MongoDB collections |
| `src/` | Website (React) |
| `test/` | Automated tests |

`node manage_users.js` lists and edits users and shows contact messages.

## Where the data comes from

| Data | Source |
| --- | --- |
| Fund list, returns, ratings, risk, holdings | Groww |
| Fund NAV history | MFAPI |
| Indices, ETFs, stock prices | TradingView (up to 15 minutes delayed) |
| Stock price history | Yahoo Finance, then Groww |
| IPOs | Groww |
| News | Moneycontrol |

These are public but mostly unofficial, so any of them can change. When one fails, the app shows the last good data with
its time, or says the data isn't available. It never fills gaps with made-up values.
