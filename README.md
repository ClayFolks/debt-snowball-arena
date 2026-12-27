# Debt Payoff Arena

Debt Payoff Studio is a professional amortization and strategy engine. Build a portfolio of credit cards, auto loans, student loans, personal loans and mortgages, then compare payoff strategies side by side with payoff dates, interest saved, charts and a full month-by-month schedule.

**Live app:** https://clayfolks.github.io/debt-snowball-arena/

## Languages and tech stack

| Part | Built with |
| --- | --- |
| Web app (PWA) | HTML5, CSS3, JavaScript (ES modules), SVG charts, no build step |
| Mobile app | TypeScript, React Native (Expo) |
| Payoff engine, CLI and HTTP service | Go |
| Schedule exporter and studio analytics | Python |
| REST API | Node.js |
| Example and test data | JSON |

## What it does

- Portfolio manager: add, edit, delete and reorder debts, each with type, balance, APR, minimum payment as a fixed amount or a percent of balance (with a floor), optional promotional APR with an end month and revert APR, balance transfer fee and due day
- Strategy comparison: Avalanche (highest APR), Snowball (lowest balance), Custom priority order, Consolidation loan and Balance transfer, against a minimum-payments-only baseline
- For each strategy: payoff month and year, total interest, interest saved and months saved versus minimums, and the monthly payment budget
- Extra monthly payment plus scheduled one-time payments such as a tax refund or bonus
- Charts: balance paydown by strategy, cumulative interest paid, and monthly principal versus interest
- Month-by-month amortization schedule, filterable by strategy and by individual debt or the whole portfolio
- Saved scenarios in this browser, scenario JSON download and upload, CSV and JSON schedule export, and a printable payoff plan report
- Dark graphite theme by default, with a light theme, and a responsive layout for phones

## How the math works

Each month adds interest (balance × APR ÷ 12, rounded to the cent), pays every minimum, then sends the extra payment, any lump sum and the minimums freed by paid-off debts to the current target. Promotional rates apply through their end month and then switch to the revert APR. Percentage minimums are recalculated from the balance each month and never fall below the floor.

The consolidation loan adds an origination fee to the combined balance and repays it with a fixed amortized payment over the chosen term. The balance transfer moves credit card balances to a promotional card, adds the transfer fee, and keeps the other loans as they are.

The studio engine is written three times, in JavaScript (`web/studio.js`), Go (`go/studio`) and Python (`python/studio.py`). All three must give identical results on the scenarios in `tests/studio-vectors.json`. The original comparison engine in `web/core.js`, `go/engine` and `python/payoff.py` is unchanged and still covered by `tests/vectors.json`.

Estimates assume no new charges. **This is a planning tool, not financial advice.**

## Run it

```bash
npm start              # web app and REST API on http://localhost:3000
npm test
npm run test:go
npm run test:python
python3 python/studio.py --check
npm run sync           # after editing data/ or web/core.js
```

No packages to install for the web app or REST API (Node 20 or newer).

### REST API (Node.js)

Send dollars and percent. Results are in cents.

| Method | Path | Body |
| --- | --- | --- |
| GET | `/api/health` | |
| GET | `/api/plans` | |
| GET | `/api/examples` | |
| POST | `/api/compare` | `{ "debts": [...], "extra": 200 }` |
| POST | `/api/schedule` | the same, plus `"plan": "snowball"` |
| POST | `/api/curve` | the same, plus `"maxExtra": 1000, "steps": 20` |
| POST | `/api/studio/compare` | `{ "debts": [...], "extra": 300, "lumps": [...], "consolidation": {...}, "transfer": {...} }` |

### Go

```bash
cd go
go run . ../tests/sample.json     # comparison table in the terminal
go run . -serve :8080             # POST /compare
go test ./...                     # includes the studio engine checks
```

### Python

Standard library only.

```bash
python3 python/payoff.py tests/sample.json --plan snowball --start 2027-01 > plan.csv
python3 python/studio.py scenario.json
```

### Mobile app (Expo)

```bash
cd mobile
npm install
npm start
```

## Layout

```
web/      installable web app, the studio engine and the original comparison engine
data/     example debts as JSON
go/       Go engines, CLI and HTTP service
python/   Python schedule exporter and studio analytics
api/      Node.js REST API
mobile/   TypeScript and React Native app
tests/    engine and API tests, shared test vectors
```

## Free vs. Pro

The free preview covers a portfolio of up to three debts with the overview, strategy comparison and charts. Pro unlocks larger portfolios, one-time payments, saved scenarios, CSV and JSON export, and the printable payoff plan report.

- [Debt Payoff Arena Pro Unlock, $4.99 on Payhip](https://payhip.com/b/pP5FV)
- [Debt Payoff Arena Pro Unlock, $4.99 on Ko-fi](https://ko-fi.com/s/45c58255f7)
- [ClayFolks Bundle 3 — 9 Pro Apps & Kits, $24.99 on Payhip](https://payhip.com/b/kYZSI) or [$24.99 on Ko-fi](https://ko-fi.com/s/345e9e7b12): includes Debt Payoff Arena Pro
- [$29.99 ClayFolks All-Access Pass](https://payhip.com/b/DQT94): unlocks Pro here and in the other ClayFolks Pro apps

To activate, click **Unlock Pro** in the app and paste your license key. The key is checked on your device.

## License

MIT. Copyright (c) 2026 ClayFolks.
