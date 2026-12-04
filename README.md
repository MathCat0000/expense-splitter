# Expense Splitter

Split shared costs with friends, roommates, and travel companions. Flexible split types, multi-currency support, and clear settlement tracking keep everyone square.

**Live demo:** [mathcat0000.github.io/expense-splitter](https://mathcat0000.github.io/expense-splitter/)
**Current release:** [v1.0-frontend](https://github.com/MathCat0000/expense-splitter/releases/tag/v1.0-frontend)

[![CI](https://github.com/MathCat0000/expense-splitter/actions/workflows/ci.yml/badge.svg)](https://github.com/MathCat0000/expense-splitter/actions/workflows/ci.yml)

![Guest dashboard of Expense Splitter](./screenshot.png)

Expense Splitter is a versioned product. I chose it because one product has to carry the whole software engineering cycle: a written domain model, exact money arithmetic, application state, persistence, an interface people can use, tests, and a public release.

[v1.0-frontend](https://github.com/MathCat0000/expense-splitter/releases/tag/v1.0-frontend) is the frontend. Balances, debts, and settlements are calculated in the browser and stored locally. The live site is the GitHub Pages build of this repository. The next version adds a backend, accounts, and shared state across devices.

## Origin

This started from the [Frontend Mentor Expense Splitter](https://www.frontendmentor.io/challenges/expense-splitter) challenge brief, including its guest sample data. The domain model, the architecture, the tests, and the code are mine.

## What it does

Open the app and choose **Try as a Guest**. The demo loads five groups and their expenses: a mixed-currency trip, a roommate household with recurring rent, an office lunch crew, a one-off gift collection, and a camping weekend. From there you can:

- create groups and add members, including people without an email
- log expenses split equally, by exact amounts, by percentage, or by shares
- record expenses in another currency and keep the rate used at the time
- see who owes whom, with suggested pairwise payments
- record a settlement, including a partial one, without paying more than is owed
- filter activity by category, member, and date
- add custom categories and recurring expenses
- switch between light and dark mode

Money is stored as integer minor units. Conversions and rounding use `big.js` with half-up rounding. Views and balances are derived from expenses and settlements; they are not stored as a second source of truth.

## Domain logic

The rules are written down before they appear in the interface. The UI collects input and renders results. It does not decide how a split, a balance, or a settlement is calculated.

| Document | What it fixes |
| --- | --- |
| [Domain model](spec/domain-model.md) | Entities, value objects, and the persisted shape versus derived projections |
| [Mathematical model](spec/mathematical-model.md) | Minor units, half-up rounding, the four split methods, currency conversion, balances, and greedy settlement |
| [Behavior catalog](spec/behavior-catalog.md) | Observable behavior, invalid cases, and the invariants the tests check |

The same rules are implemented in `src/domain/`:

| Module | Responsibility |
| --- | --- |
| `money.ts` | Parse a decimal, normalize it to minor units, reject a non-finite or negative amount |
| `splits.ts` | Equal, exact, percentage, and shares allocation, including the residual minor unit |
| `currency.ts` | Convert an amount with a captured rate snapshot |
| `balances.ts` | Net balances and pairwise settlement suggestions |
| `recurrences.ts` | Weekly, biweekly, and monthly occurrence generation |
| `types.ts` | The canonical types those functions share |

`src/application/reducer.ts` applies those functions to state changes. `src/infrastructure/hydration.ts` checks that stored and seed data still satisfy the same contracts.

## Stack

| Layer | Choice |
| --- | --- |
| UI | React 19 |
| Language | TypeScript |
| Build | Vite |
| Tests | Vitest and React Testing Library |
| Money | `big.js` |
| Rates | Frankfurter, with a local reference-rate fallback |
| Persistence | Versioned `localStorage`, with the JSON seed as recovery |

## Run it locally

```bash
npm install
npm run dev
```

Other checks:

```bash
npm test
npm run typecheck
npm run build
```

Guest data lives in `data/sample-groups.json`. No environment variables are required for the local demo. If the exchange-rate service is unavailable, the app uses `data/reference-rates.json` and says so. A pair with no cached or reference rate cannot be saved.

## Versions

**v1.0-frontend** includes group management, flexible splits, multi-currency expenses, balances and settlements, categories and filters, recurring expenses, an activity feed, and the guest landing page.

The proposed shared version uses Django and PostgreSQL. The [architecture roadmap for external review](spec/architecture-roadmap.md) sets out each milestone, its design questions, and the evidence needed to move forward.

## License

[MIT](./LICENSE)
