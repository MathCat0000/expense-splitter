# Mathematical Model — Expense Splitter

## Purpose

This document defines the mathematics of the domain independently of React, the browser, and persistence. It serves to reduce cognitive load: every function must have explicit inputs, outputs, invariants, and edge cases before it is integrated into the interface.

The UI must not contain financial rules. It must collect input, invoke domain functions, and display results.

## Model boundaries

### Inside the mathematical model

- representation of amounts;
- precision and rounding;
- equal, exact, percentage, and shares splits;
- currency conversion;
- balances;
- settlement;
- filters and aggregations;
- categories and percentages;
- recurrences;
- data validation;
- state transitions that add, modify, or remove data.

### Outside the mathematical model

- visual layout of components;
- colors, icons, and animations;
- choice among modal, drawer, or page;
- exact microcopy text;
- navigation not associated with a data change.

These elements still have behavior and accessibility requirements, but they are not financial functions.

## Notation

- `G` = group;
- `M` = set of the group's members;
- `m` = individual member;
- `E` = set of expenses;
- `e` = individual expense;
- `S` = set of settlements;
- `s` = individual settlement;
- `C_G` = group's default currency;
- `A(e)` = original amount of expense `e`;
- `C(e)` = original currency of expense `e`;
- `R(e)` = rate from `C(e)` to `C_G`;
- `Q(e,m)` = share of expense `e` assigned to member `m`;
- `P(e)` = payer of expense `e`;
- `B(G,m)` = net balance of member `m` in group `G`.

## Decisions confirmed so far

These decisions are already defined well enough to enter the model:

1. Every group has a reference currency `C_G`.
2. Original amounts and original currencies must be kept; the group's currency is the common context for derived calculations.
3. Changing the group's currency is an operation supported by the domain, but it requires a complete, atomic recalculation of derived amounts through a single historical rate between the old and the new reference currency.
4. Remainder distribution must be deterministic and independent of the visual order of the controls.
5. Monetary calculations must not depend directly on JavaScript floating-point arithmetic.
6. The settlement-suggestions system will be limited to a maximum of three candidate algorithms before choosing the one to implement.
7. The member filter must distinguish at least the member who paid from the member included in the split.
8. For an expense, the rate is captured at entry time and saved together with the conversion data.
9. Requests to the currency API must be reduced through caching and local snapshots; a direct call from the browser is acceptable for a public API without secrets, in the project's mock context.
10. Internal amounts will be safe JavaScript integers in minor units; rates will be decimal strings processed with `big.js` and `ROUND_HALF_UP` rounding.
11. The split is closed in the expense's original currency; each final share is then converted and rounded in the group's currency, with total reconciliation according to the stable member order.
12. If Frankfurter is unavailable, the system does not ask the user to enter a rate: it uses a local reference file. If the file does not contain an applicable currency pair, the expense cannot be saved.
13. Recurring occurrences are generated automatically when the dashboard opens, and generation must be idempotent.
14. A group can be created with an empty member set; a member's identity is the stable ID, not the name.
15. Archiving is valid only when the member's balance is zero; the member becomes unselectable for new operations without being removed from historical references.
16. The final shares `Q(e,m)` are canonical for the balance; `splitType` is a method for constructing or editing the shares.
17. A settlement is valid only if the amount does not exceed the paying member's available debt.
18. The minimum threshold of an amount is one useful minor unit of the currency: `10^-minorDigits(currency)` when the currency has a fractional representation, otherwise `1`.
19. Every local installation has a stable `localUserId` and every group has an `ownerId`; administrative transitions are valid only within the local ownership scope defined by the group.

### Operational interpretation of the decisions

- The group's currency `C_G` is the target currency of all derived calculations.
- The expense's original amount is not replaced by the converted value.
- The stable order of the group's members determines who receives the residual units.
- Conceptual rounding is `half up`, but it is not implemented with `number.toFixed()` during calculations.
- `toFixed()` may be used only in the final presentation and only when the currency's precision requires it.
- Internal amounts will not use `BigInt`: they will be validated with `Number.isSafeInteger` to keep serialization simple in local storage.
- Rates will not be represented as `number` in the domain: they will be stored as decimal strings and passed to `big.js`.
- Shares will not be recalculated directly in the group's currency: the split is closed in the original currency first, then the final shares are converted.
- The currency fallback is a local, declared data source, not a manual input from the user.
- In the mock, changing the group's currency is a single revaluation: all amounts already derived are converted from the old reference currency to the new one using the same historical snapshot.
- Opening the dashboard runs recurrence synchronization before the final state is displayed; the same occurrence is generated at most once.
- Net balance greedy is the primary algorithm for settlement suggestions; the other algorithms are not part of the first implementation.

These decisions do not yet fix every implementation detail. Undetermined parts remain marked as `OPEN`.

## 1. Monetary representation

### Requirement

Amounts must be comparable, summable, and rounded deterministically.

### Confirmed decision

Monetary amounts will be handled internally in integer minor units, or with an equivalent mechanism that eliminates floating-point errors:

```text
USD 10.25 → 1025 cents
JPY 4850  → 4850 yen
```

The `number` representation in the JSON file is an input/output format; it does not have to be the internal representation of the calculations.

The exact representation of decimal rates will use `big.js`: integer amounts alone do not solve multiplication by a fractional rate.

### Input normalization

The minimum valid threshold is one minor unit of the currency. Amounts with more decimal places than the currency's precision are not rejected: they are normalized once on entry using `ROUND_HALF_UP` and then converted into integer minor units. If normalization produces zero, the amount is invalid:

```text
normalizeAmountInput(rawAmount, currency)
→ parseDecimal(rawAmount)
→ roundHalfUpToCurrencyPrecision(decimal, currency)
→ toMinor(normalizedAmount, currency)
```

Examples:

```text
USD 10.999 → USD 11.00 → 1100 cents
JPY 1000.5 → JPY 1001   → 1001 yen
```

The input must still be finite, numeric, and strictly positive. Input normalization is distinct from the later rounding of conversions and splits.

### Local ownership

```text
canAccessGroup(localUserId, group) =
  group.ownerId === localUserId
  OR exists member in group.members where
       member.localUserId === localUserId AND member.archived === false

canDeleteGroup(localUserId, group) =
  group.ownerId === localUserId
```

The first function defines the local scope and enables non-destructive operations. The second protects destructive operations on the group and on the history. Neither constitutes authentication: the check must be applied in the reducer or in the command handlers, not only hidden in the UI.

```text
archiveMember(state, memberId) is valid only if balance(state, memberId) = 0
```

### Functions

```text
minorUnit(currency) → integer
minorDigits(currency) → integer
toMinor(amount, currency) → integer
fromMinor(minorAmount, currency) → displayAmount
```

For every currency we define:

```text
minorFactor(currency) = 10 ^ minorDigits(currency)
```

For example:

```text
USD → minorFactor = 100
JPY → minorFactor = 1
```

### Invariants

1. A valid monetary amount is finite and non-negative.
2. An amount entered by the user is normalized to the currency's precision before it enters the domain.
3. The sum of amounts in minor units does not introduce floating-point error.
4. Conversion to display does not modify the internal value.

### Open decisions

- whether to allow amounts equal to zero for expenses;
- which currency codes and precisions to support beyond the ten minimum ones.

## 2. Rounding and remainder allocation

### Equal split

For an integer amount `A` and `n` participants:

```text
base = floor(A / n)
remainder = A mod n
```

The share of participant `i` is:

```text
share[i] = base + 1  if i belongs to the first `remainder` participants
share[i] = base      otherwise
```

### Properties

```text
sum(share[i]) = A
max(share[i]) - min(share[i]) <= 1
```

### Confirmed decision

`allocationOrder` will be the stable order of the group's members. It will not depend on the visual order of selection, on rendering, or on the payer.

The criterion must be independent of the UI rendering.

The choice changes who receives the residual, but it does not change the total or the global correctness of the balance.

### Decimal rounding

The conceptual method will be `half up`. For monetary amounts, the result will be converted to the target currency's precision and then allocated so that the total is preserved.

`toFixed(2)` is not the mathematical function of the domain: it returns a string, depends on `number`, and does not hold for currencies whose precision is not two decimal places. It may be used only in the final presentation when the target currency requires two decimal places.

## 3. Split validation

### General predicate

```text
isValidSplit(e, split) → boolean
```

The split is valid if:

1. there is at least one participant;
2. every participant belongs to `M`;
3. every member appears at most once;
4. the shares follow the rule of the split type;
5. the sum of the shares equals the amount `A(e)` after remainder allocation.

### Equal

```text
equalSplit(A, participants, allocationOrder) → Q
```

### Exact

```text
exactSplit(A, assignedAmounts) → Q
```

Condition:

```text
sum(assignedAmounts) = A
```

### Percentage

For percentages `p_i`:

```text
sum(p_i) = 100
rawShare[i] = A × p_i / 100
Q = allocateRounding(rawShare)
```

Conditions:

```text
p_i >= 0
sum(p_i) = 100
```

### Shares

For shares `w_i`:

```text
W = sum(w_i)
rawShare[i] = A × w_i / W
Q = allocateRounding(rawShare)
```

Conditions:

```text
w_i >= 0
W > 0
```

The semantics of `w_i = 0` must be chosen: member present with a zero share, or member excluded.

## 4. Currency conversion

### Function

```text
convert(amountMinor, sourceCurrency, targetCurrency, rate) → targetMinor
```

The rate is expressed between major units of the currencies. If `rate` indicates how many major units of the target currency are equivalent to one major unit of the source currency:

```text
sourceMajor = amountMinor / minorFactor(sourceCurrency)
targetRawMinor = sourceMajor × rate × minorFactor(targetCurrency)
targetMinor = roundHalfUp(targetRawMinor)
```

Conceptual example:

```text
1000 JPY × 0.0065 USD/JPY = 6.5 USD
6.5 USD × 100 = 650 cents
```

Multiplying `1000 × 0.0065` directly and interpreting the result as cents would be wrong.

If source and target coincide:

```text
convert(x, C, C, rate) = x
```

### Split conversion pipeline

Conversion of a split expense happens in four distinct steps:

```text
sourceShares = splitInOriginalCurrency(total, input)
convertedShares[i] = roundHalfUp(convert(sourceShares[i], rate))
convertedTotal = roundHalfUp(convert(total, rate))
delta = convertedTotal - sum(convertedShares)
reconciledShares = distributeDelta(convertedShares, delta, allocationOrder)
```

Reconciliation must guarantee:

```text
sum(reconciledShares) = convertedTotal
```

For `delta > 0`, one minor unit is added at a time following the stable member order. For `delta < 0`, one minor unit is subtracted at a time in the same order, skipping shares that would become negative. The algorithm must not produce negative shares.

Example with stable order `A, B, C`:

```text
original split: 334 + 333 + 333 JPY = 1000 JPY
rate: 0.0065 USD/JPY
rounded converted shares: 217 + 216 + 216 cents = 649 cents
rounded converted total: 650 cents
delta: +1 cent
reconciled result: 218 + 216 + 216 cents = 650 cents
```

### Confirmed rules

- every expense keeps the rate used at the time of recording;
- the user may replace a valid rate through the explicit override provided by the multi-currency requirement, but cannot enter a rate as a fallback when Frankfurter does not respond;
- the settlement keeps its own rate if the currency differs from the group's currency;
- balances are calculated exclusively in the group's currency.
- the rate is interpreted between major units and converted into minor units only after multiplication;

The value saved for a conversion must contain at least:

```text
sourceCurrency
targetCurrency
rate
rateDate
source
fetchedAt
```

`source` must distinguish at least:

```text
"frankfurter" | "cache" | "reference-file"
```

The acquisition flow is:

```text
valid cache for the requested pair/date
→ Frankfurter
→ local reference file
→ validation error and save blocked
```

When Frankfurter is used, the application must save the snapshot used in the calculation. When the reference file is used, it must also save the rate date contained in the file and visually indicate that it is a fallback. The API must not be queried again to silently reinterpret an expense that has already been recorded.

### Open decisions

- whether the rate is stored relative to the original unit or the minor unit;

## 5. An expense's contribution to the balance

For every expense `e`, we convert the amount and the shares into the group's currency:

```text
total(e) = convert(A(e), C(e), C_G, R(e))
owed(e,m) = reconciledConvertedShare(e,m)
```

`reconciledConvertedShare(e,m)` is the result of the split conversion pipeline described in the previous section; it is not an independent, unreconciled conversion.

The expense's contribution to member `m` is:

```text
expenseContribution(e,m) =
  +total(e)  if P(e) = m
  -owed(e,m) if m participates in the split
  0          otherwise
```

If the payer participates in the split, the two contributions are added.

### Expense invariant

```text
sum(expenseContribution(e,m) for every m) = 0
```

This equality holds only if the converted shares are reallocated with a rule that preserves the converted total.

## 6. A settlement's contribution

For a settlement `s` from `from(s)` toward `to(s)`:

```text
settlementAmount(s) = convert(amount(s), currency(s), C_G, rate(s))
```

Contribution:

```text
settlementContribution(s,m) =
  +settlementAmount(s) if from(s) = m
  -settlementAmount(s) if to(s) = m
  0                     otherwise
```

### Validity

```text
from(s) != to(s)
amount(s) > 0
from(s) ∈ M
to(s) ∈ M
```

In addition, the settlement must not exceed the available debt according to the chosen suggestion algorithm, unless the domain allows voluntary credits.

## 7. Net balance

The balance of member `m` is:

```text
B(G,m) =
  sum(expenseContribution(e,m) for e ∈ E)
  + sum(settlementContribution(s,m) for s ∈ S)
```

Interpretation:

- `B > 0`: the member is owed money;
- `B < 0`: the member owes money;
- `B = 0`: the member is settled.

### Global invariant

```text
sum(B(G,m) for m ∈ M) = 0
```

### Settled group state

```text
isSettled(G) = every(B(G,m) = 0 within monetary tolerance)
```

The tolerance must be expressed in minor units, not through an arbitrary floating-point comparison.

### Changing the group's currency

Let `C_old` be the group's old currency, `C_new` the new currency, and `R_rebase` a single historical rate captured for the operation.

In the mock, the change does not fetch a new historical rate for every expense. It reconverts, once, the derived data already expressed in `C_old`:

```text
derivedAmountNew = roundHalfUp(convert(derivedAmountOld, C_old, C_new, R_rebase))
```

For every expense, the total and the shares are reconverted into the new currency and then reconciled with the same remainder-allocation rule. Settlements are reconverted individually. Balances are not converted directly: they are recalculated from the reconverted expenses and settlements.

The transition must be atomic:

```text
prepare rate snapshot
→ convert all derived amounts
→ validate all results
→ change C_G
→ recalculate balances and suggestions
→ persist once
```

Original amounts, original currencies, and historical events are not modified. This is a conscious simplification of the mock: revaluation is not equivalent to fetching the direct historical rate between each expense's original currency and `C_new`.

If the historical rate `C_old → C_new` is available neither in the API nor in the reference file, the change is rejected without modifying state.

### Frontend-only version limit

The first version allows at most one change of the group's currency for each group. A second attempt is rejected without modifying state.

A future full-stack version may allow multiple changes by reconstructing every conversion from the expenses' original data and using direct historical rates for each date and currency pair. This capability is outside the mock's perimeter.

## 8. Pairwise settlement suggestions

### Input

```text
balances = { m → B(G,m) }
```

We separate:

```text
creditors = members where B(G,m) > 0
debtors   = members where B(G,m) < 0
```

### Algorithm B — net balance greedy

1. builds debtors and creditors while preserving the stable order of members in the group;
2. selects the first debtor `d` and the first creditor `c` that are still active;
3. calculates `amount = min(abs(balance[d]), balance[c])`;
4. produces `d → c` for `amount`;
5. reduces both values;
6. removes a member when their residual is zero;
7. repeats until exhaustion.

The result is deterministic: given equal balances, the order of the group's members resolves every tie. The algorithm does not reconstruct the history of the pairs that generated the debt and does not claim to globally minimize the number of transactions; it produces a simple, reproducible, and verifiable proposal.

### Suggestion properties

For a group with valid balances:

```text
sum(suggestion.amount) = sum(abs(B(G,m)) for m where B(G,m) < 0)
```

Applying all suggestions to the group:

```text
every(B(G,m) = 0 within monetary tolerance)
```

With the same input, the output must be identical regardless of the UI rendering order.

### Critical point

Net balances do not necessarily preserve the history of the pairs that generated the debt. The greedy algorithm is therefore a settlement proposal, not a historical reconstruction.

Algorithm B is the primary strategy of the first implementation and must be verified with tests of determinism, total preservation, balance completion, and residual handling.

## 9. Totals and breakdown

### Total spent

```text
totalSpent(G, filter) =
  sum(total(e) for e ∈ E if matches(e, filter))
```

### Total paid by a member

```text
totalPaid(G,m,filter) =
  sum(total(e) for e ∈ E if P(e) = m and matches(e, filter))
```

### Total owed by a member

```text
totalOwed(G,m,filter) =
  sum(owed(e,m) for e ∈ E if m participates and matches(e, filter))
```

### Total per category

```text
categoryTotal(G,c,filter) =
  sum(total(e) for e ∈ E if category(e) = c and matches(e, filter))
```

### Category percentage

```text
categoryPercentage(c) = categoryTotal(c) / totalSpent × 100
```

If `totalSpent = 0`, the percentage must be represented as an unavailable state or as zero according to an explicit decision, never as `NaN` or infinity.

## 10. Filters as pure functions

```text
matches(expense, filter) → boolean
filterExpenses(expenses, filter) → expenses[]
```

The compound filter is the intersection of the active predicates:

```text
matches(e, f) =
  matchesCategory(e,f)
  AND matchesDateRange(e,f)
  AND matchesMember(e,f)
```

Applying or removing a filter does not modify the domain. It modifies only the displayed projection.

`matchesMember` will use an explicit mode:

```text
memberMode = "paidBy"
memberMode = "includedInSplit"
memberMode = "involved"
```

The definitions are:

```text
matchesMember(e, m, "paidBy") = P(e) = m
matchesMember(e, m, "includedInSplit") = m ∈ participants(e)
matchesMember(e, m, "involved") = P(e) = m OR m ∈ participants(e)
```

The UI must make at least `paidBy` and `includedInSplit` distinguishable; `involved` is the useful combination for a general search.

## 11. Recurrences

A recurrence is a rule that generates concrete expenses. The template and the generated occurrences are distinct entities.

### Rule representation

```text
RecurrenceRule =
  WeeklyRule
  | BiweeklyRule
  | MonthlyRule
```

Conceptual form equivalent to the TypeScript types:

```text
WeeklyRule = {
  frequency: "weekly",
  weekday
}

BiweeklyRule = {
  frequency: "biweekly",
  weekday
}

MonthlyRule = {
  frequency: "monthly",
  dayOfMonth,
  invalidDayPolicy: "last-day"
}
```

The complete template is:

```text
RecurringTemplate = {
  id,
  sourceExpense,
  rule,
  startDate,
  endDate?,
  status: "active" | "paused" | "ended"
}
```

Occurrences are independent records:

```text
RecurrenceOccurrence = {
  id,
  templateId,
  scheduledDate,
  expenseId,
  status: "generated" | "cancelled"
}
```

For a monthly rule, `dayOfMonth` is the desired day and is not replaced by the actual day used in a shorter month. With `invalidDayPolicy = "last-day"`:

```text
31 January → 28/29 February → 31 March
```
```

### Functions

```text
nextOccurrence(template, date) → date?
generateOccurrences(template, period) → Expense[]
syncRecurringOccurrences(state, dashboardDate) → state
pauseTemplate(template) → template
resumeTemplate(template) → template
```

### Invariants

- the same occurrence is not generated twice;
- editing the template does not mutate expenses already generated;
- an override of a single occurrence does not modify the template;
- a paused recurrence does not produce new occurrences.

Synchronization is run automatically when the dashboard opens:

```text
openDashboard
→ loadState
→ findDueOccurrences
→ generateMissingOccurrences
→ persistState
→ renderDashboard
```

A page reload or a second opening of the dashboard must not duplicate occurrences already generated.

### Open decisions

No open decisions remain for the basic representation and generation of recurrences. Possible future extensions, such as yearly frequencies or business calendars, are outside the current perimeter.

## 12. State transitions

The domain can be treated as a pure function:

```text
reduce(state, action) → nextState
```

Minimum actions:

```text
createGroup
updateGroup
deleteGroup
addMember
updateMember
removeMember
addExpense
updateExpense
deleteExpense
addSettlement
updateSettlement
deleteSettlement
setFilters
setTheme
createRecurringTemplate
updateRecurringTemplate
pauseRecurringTemplate
```

For every action the following must be specified:

1. preconditions;
2. input validation;
3. state transformation;
4. derived values to recalculate;
5. activity event to produce;
6. any effect on persistence.

Abstract example:

```text
addExpense(state, input)
→ validateExpense(input)
→ appendExpense(state, input)
→ recalculateDerivedBalances(state)
→ appendActivity(state, ExpenseAdded)
→ persist(state)
```

## 13. Local persistence

Persistence is a projection of state, not the source of the mathematics:

```text
serialize(state) → json
deserialize(json) → state | error
hydrate(storage, seedFile) → HydrationResult
```

The loading priority is:

```text
loadState()
→ read localStorage
→ if valid: deserialize + normalize
→ if absent or invalid: read seed + validate + normalize
→ persist normalized state when possible
→ return state + persistence status
```

Normalization is performed on load, not during every React render. Derived data are not saved: they are rebuilt through pure projections from the canonical state.

### Storage contract

The mock uses a namespaced key and a versioned envelope:

```text
storageKey = "expense-splitter:state"

StorageEnvelope = {
  schemaVersion,
  savedAt,
  state
}
```

TypeScript is not sufficient to validate JSON coming from the browser: the content must pass runtime validation before it enters the domain.

```text
validateEnvelope(raw) → valid envelope | validation error
validateState(envelope.state) → valid state | validation error
```

### Hydration states

```text
HydrationResult =
  { status: "persisted", state }
  | { status: "seeded", state }
  | { status: "recovered", state, reason }
  | { status: "volatile", state, reason }
  | { status: "fatal", error }
```

### Protocol

```text
1. try to read storageKey;
2. if the key does not exist, load and validate the seed JSON;
3. if the envelope and the state are valid, use the persisted state;
4. if the JSON is invalid, the schema is incompatible, or validation fails:
   load and validate the seed JSON, then try to rewrite it;
5. if reading or writing is blocked by the browser:
   use the valid seed in memory and return status="volatile";
6. if the seed JSON also fails validation:
   return status="fatal".
```

Recovery from corrupted data does not attempt a partial repair and does not promise to recover changes that are no longer readable. It restores the valid seed and produces an observable notice. A valid local state is never replaced by the seed.

After a valid transition, the app updates the in-memory state and attempts persistence. If the write fails, the session continues in memory with `status="volatile"`; the interface must indicate that changes might be lost on refresh.

The local seed JSON file is a static reference asset, not a second source of user state.

The hydration procedure is:

```text
read localStorage
→ if missing: parse and validate seed JSON → persist → seededState
→ if valid: deserialize and validate → initialState
→ if corrupted or invalid: parse and validate seed JSON → persist → recoveryState
→ if localStorage is not accessible: parse and validate seed JSON → in-memory state
```

The seed must not overwrite a valid local state. Recovery from corrupted data does not reconstruct the user's changes: it restores the valid demo state and must produce an observable notice. If the seed file is also unreadable or fails validation, the application must show an explicit startup error.

### Invariants

- serializing and deserializing preserves the valid domain;
- saving happens only after a valid transition;
- corrupted data do not enter the domain directly without validation;
- demo data are used only when no valid persisted state exists.
- a valid local state is never replaced by the seeds;
- technical unavailability of localStorage is not disguised as successful persistence.
- storage content enters the domain only after parsing and runtime validation;
- an envelope with an unsupported version is not interpreted as current state;
- every hydration result communicates whether the state is persisted, seed, recovered, volatile, or fatal.

## 14. Theme

The theme is a discrete state:

```text
Theme = "light" | "dark" | "system"
resolveTheme(theme, systemPreference) → "light" | "dark"
```

The manual choice prevails over the system preference. The result must remain stable after refresh if theme persistence is implemented.

## 15. Minimum mathematical tests

Every domain function must be verified with:

### Examples

- `$100 / 3` produces shares that sum to `$100`;
- `$24.50 / 4` produces `$6.13`, `$6.13`, `$6.12`, `$6.12` according to the chosen order;
- `4850 JPY / 4` produces integer shares that sum to `4850 JPY`;
- percentages `30/20/30/20` are valid;
- percentages `30/20/30/10` are invalid;
- an exact split with an incorrect sum is invalid;
- shares `2/2/1/1` preserve the ratio;
- an expense added and then removed restores the balances;
- a full settlement brings the debt to zero;
- a partial settlement reduces the debt without reversing it;
- the sum of the balances remains zero.

### Properties

```text
sum(equalSplit(A, members)) = A
sum(validSplit(A, input)) = A
sum(groupBalances(G)) = 0
filter(filter(expenses, f1), f2) = filter(expenses, f1 AND f2)
delete(add(state, entity), entity) = state

linkedTo(member, expense) =
  expense.paidBy === member.id
  OR exists split in expense.splits where split.memberId === member.id

linkedTo(member, settlement) =
  settlement.from === member.id OR settlement.to === member.id

inDateRange(timestamp, from, to) =
  from <= timestamp AND timestamp <= to
```

The properties must be translated into unit tests before the React integrations.

## Decisions still to close

Still to close:

- no further detail on the member lifecycle in the first version.

Future extensions deferred, such as additional currencies, yearly recurrences/business calendars, and further changes of the group's currency, are outside the current frontend-only perimeter.
