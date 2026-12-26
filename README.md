# Debt Payoff Arena

Avalanche or snowball? Enter your balances and watch both payoff plans run side by side, with payoff dates, interest and the month each debt disappears.

**Live app:** https://clayfolks.github.io/debt-snowball-arena/

## Languages and tech stack

| Part | Built with |
| --- | --- |
| Web app (PWA) | HTML5, CSS3, JavaScript, no build step |
| Mobile app | TypeScript, React Native (Expo) |
| Payoff engine, CLI and HTTP service | Go |
| Schedule exporter | Python |
| REST API | Node.js |
| Example and test data | JSON |

## What it does

- Compares avalanche (highest APR first) with snowball (smallest balance first) on dates, interest and first debt cleared
- Draws both plans on one mirrored timeline that you can drag or play
- Charts how much interest each extra monthly dollar saves
- Adds three more plans: cash flow, your own order, and minimums only
- Handles one-time payments such as a refund or bonus
- Warns when a minimum payment does not cover the interest
- Lists every payment by month, with CSV export and saved plans as JSON
- Installs as an app and works offline; your numbers stay in your browser

## How the math works

Each month adds interest (balance × APR ÷ 12, rounded to the cent), pays every minimum, then sends the rest to the current target. When a debt is cleared, its minimum rolls to the next one.

It assumes fixed rates, fixed minimums and no new charges. Real card minimums usually shrink with the balance, and most cards charge interest daily, so your statement will differ a little. **This is a planning tool, not financial advice.**

The engine is written three times, in JavaScript, Go and Python. All three work in whole cents and must give identical results on the 20 households in `tests/vectors.json`.

## Run it

```bash
npm start            # web app and REST API on http://localhost:3000
npm test
npm run test:go
npm run test:python
npm run sync         # after editing data/ or web/core.js
npm run vectors      # after changing the math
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

```bash
curl -X POST localhost:3000/api/compare -H 'Content-Type: application/json' -d @tests/sample.json
```

### Go

```bash
cd go
go run . ../tests/sample.json     # comparison table in the terminal
go run . -serve :8080             # POST /compare
```

### Python

Standard library only.

```bash
python3 python/payoff.py tests/sample.json --plan snowball --start 2027-01 > plan.csv
```

### Mobile app (Expo)

```bash
cd mobile
npm install
npm start
```

## Layout

```
web/      installable web app and the JavaScript engine
data/     example debts as JSON
go/       Go engine, CLI and HTTP service
python/   Python schedule exporter
api/      Node.js REST API
mobile/   TypeScript and React Native app
tests/    engine and API tests, shared test vectors
```

## Free vs. Pro

The free preview covers about 25% of the features: up to three debts, avalanche against snowball, and the timeline. Pro unlocks more debts, the extra-payment curve, all five plans, one-time payments, the full schedule, CSV export and saved plans.

- [$29.99 ClayFolks All-Access Pass](https://payhip.com/b/DQT94): unlocks Pro here and in the other ClayFolks Pro apps

To activate, click **Unlock Pro** in the app and paste your license key. The key is checked on your device.

## License

MIT. Copyright (c) 2026 ClayFolks.
