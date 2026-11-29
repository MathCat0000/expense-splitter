# Behavior Catalog — Expense Splitter

## Purpose

This document translates the selected requirements into observable behaviors, state transformations, mathematical rules, invalid cases, and test objectives.

It is not yet a React model and it does not define the component structure. It is the behavioral contract to validate before turning the domain into code.

## Active scope

- Frontend-only, single-user application.
- No authentication.
- Demo data loaded on first access.
- Persistence through the browser's local storage.
- Requirements `1–9`, `11`, light/dark mode, adapted guest experience, data persistence, stretch `12`, `13`, and `15`.
- `14. Export & reports`: still outside the active contract.

In the frontend-only path, "guest mode" means the demonstrative first-access experience, not an account type. The technical behavior is: local loading of the demo data and editing of the data in the browser.

## Certainty levels

- **SPEC** — behavior explicitly required by the requirements.
- **DERIVED** — necessary consequence for making a requirement consistent.
- **OPEN** — the specification does not determine a single solution; a product or domain decision is required.
- **CHECK** — behavior to verify through tests, sample data, or measurement.

## Domain model

The relevant entities are:

- `Group`: container of members, expenses, settlements, reference currency, and `ownerId`;
- `Member`: person who participates in the group, with or without email, optionally linked to `localUserId` and archivable;
- `Expense`: cost incurred by a member and distributed among one or more members;
- `Split`: share of an expense assigned to a member;
- `Settlement`: payment recorded between two members;
- `Category`: predefined or custom category;
- `Activity`: event derived from a change to the group;
- `RecurringExpenseTemplate`: rule from which future expenses can be derived;
- `ExchangeRate`: rate used to convert an amount into the group's currency.

## Global invariants

These properties must remain true after every valid operation:

1. Every member referenced by an expense or a settlement belongs to the group.
2. Every expense has a single payer.
3. Every expense has at least one participant in the split.
4. The shares of a valid expense sum to the total amount in the expense's currency.
5. The percentages of a valid percentage split sum to `100%`.
6. Invalid amounts do not modify the persisted state.
7. The total value of all converted shares must match the converted total of the expense according to the chosen rounding rule.
8. The sum of a group's net balances must be `0` within the adopted monetary precision.
9. A valid settlement keeps the sum of the net balances equal to `0`.
10. A deleted expense no longer contributes to expenses, shares, balances, filters, or future reports.
11. A deleted or edited settlement must update the derived balances immediately.
12. Demo data and edited data must have the same shape as the application domain.

## 1. Access and initial loading

| ID | Level | Behavior | Observable result | Test |
|---|---|---|---|---|
| APP-01 | SPEC | The user opens the landing page | Sees the value proposition and an action to enter the app | component test |
| APP-02 | DERIVED | The user activates the entry action | The dashboard is shown | integration test |
| APP-03 | SPEC | First access without local data | The 5 demo groups are loaded | integration test |
| APP-04 | SPEC | Local data already present | The user's data are loaded instead of duplicating the seeds | storage test |
| APP-05 | DERIVED | The user refreshes the page | Application state is rebuilt from local persistence | integration test |
| APP-06 | DERIVED | Local storage absent | The local JSON file is validated, loaded, and written into the versioned envelope as the initial demo state | storage test |
| APP-07 | DERIVED | Local storage corrupted or invalid | The local JSON file is validated, rewritten, and a recovery notice is shown; unreadable changes are not reconstructed | recovery test |
| APP-08 | DERIVED | Local storage not accessible | The app uses the in-memory seed state, exposes a volatile state, and shows that persistence is not available | capability test |
| APP-09 | DERIVED | Local schema not supported | The app does not treat the data as valid and starts recovery from the seeds | migration test |

### Local ownership

| ID | Behavior | Rule |
|---|---|---|
| AUTH-LOCAL-01 | Initialize the local user | Uses the seed identity on first launch or generates a stable `localUserId` and stores it in the envelope |
| AUTH-LOCAL-02 | Create group | Sets `ownerId` to the local user who creates the group |
| AUTH-LOCAL-03 | Access a group of which the user is a member | Allows the non-destructive operations provided by the mock according to the defined scope |
| AUTH-LOCAL-04 | Access a group outside the local scope | Rejects the administrative transition without modifying state |
| AUTH-LOCAL-05 | Delete group | Requires `ownerId === localUserId` and explicit confirmation; also deletes the group's data |
| AUTH-LOCAL-06 | Attempt unauthorized deletion | Shows an error and leaves state unchanged |
| AUTH-LOCAL-07 | Modify local storage directly | Outside the security perimeter of the frontend-only app; the model does not present this as impossible |

## 2. Group management

### Creation

| ID | Behavior | Initial state | Transformation | Result |
|---|---|---|---|---|
| GRP-01 | Create a group | Dashboard | Adds name, description, currency, and timestamp | The group appears in the list |
| GRP-02 | Create a group with invalid fields | Creation form | No persisted change | Errors associated with the fields |
| GRP-03 | Create a group without members | Valid form | Creates a group with empty members | Members can be added later |
| GRP-04 | Create a group with a default currency | Valid form | Sets the group's calculation currency | Subsequent amounts use that currency |

### Members

| ID | Behavior | Rule |
|---|---|---|
| GRP-05 | Add member with a name | The name is required; the member receives a stable id |
| GRP-06 | Add optional email | The email is informational and does not create an account |
| GRP-07 | Add member with a name already present | The name is not an identity; generates a new, distinct stable id |
| GRP-08 | Edit member | Edits display data without changing the id or historical references |
| GRP-09 | Archive member with zero balance | Sets the archived state; the member is no longer selectable for new operations |
| GRP-10 | Archive member with a non-zero balance | Rejects the operation and requires the balance to be settled or the member to be removed from shared expenses first |
| GRP-11 | Archive member referenced by history | Allowed only with zero balance; no physical deletion; historical references remain resolvable |

### Editing and deletion

| ID | Behavior | Rule |
|---|---|---|
| GRP-12 | Edit name or description | Updates the group without modifying expenses and balances |
| GRP-13 | Edit default currency | Performs a single atomic revaluation of all derived values using one historical rate between the old and new currency |
| GRP-14 | Delete group with debts | Operation rejected |
| GRP-15 | Delete group with all balances at zero | Explicit confirmation, then removal of the group and its data |
| GRP-16 | Cancel deletion confirmation | No change |
| GRP-17 | View group summary | Shows expense count and total spent in the group's currency |
| GRP-18 | Attempt a second currency change | Rejects the operation in the frontend-only version without modifying state |

## 3. Expense logging

### Creation

| ID | Behavior | Rule or effect |
|---|---|---|
| EXP-01 | Open expense entry | The default split type is `equal` |
| EXP-02 | Enter description, amount, date, category, and payer | Creates an expense draft |
| EXP-03 | Select a currency different from the group's | The original amount stays in its currency |
| EXP-04 | Select payer | The payer must be a member of the group |
| EXP-05 | Save valid expense | Adds the expense to the group and recalculates derived values |
| EXP-06 | Save invalid expense | Does not modify state and shows specific errors |
| EXP-07 | Edit all fields of an expense | Recalculates shares, conversion, categories, and balances |
| EXP-08 | Delete expense | Explicit confirmation; after confirmation the expense no longer contributes to derived values |
| EXP-09 | View expense detail | Shows original amount, currency, converted amount, payer, shares, date, category, and split type |
| EXP-10 | Sort timeline | Expenses are ordered in reverse chronological order |
| EXP-11 | Two expenses with the same date | Compares the full timestamp in descending order; if the timestamp also matches, uses the stable ID as a tie-breaker |
| EXP-12 | Payment by multiple people | Not provided by the requirement; the UI must prevent or make this limit explicit |

## 4. Equal split

| ID | Behavior | Rule |
|---|---|---|
| SPL-EQ-01 | Open a new expense | All members are initially selected |
| SPL-EQ-02 | Exclude member | The excluded member does not receive a share |
| SPL-EQ-03 | Reinclude member | The member receives a share again and the calculation is redone |
| SPL-EQ-04 | Change payer | The payer's credit changes; the shares do not change because remainder allocation depends on the stable member order, not on the payer |
| SPL-EQ-05 | Split an amount with no remainder | All shares are equal |
| SPL-EQ-06 | Split an amount with a remainder | Residual minor units are distributed according to a deterministic order |
| SPL-EQ-07 | Split in a currency without decimals | The remainder is distributed in whole units |
| SPL-EQ-08 | No participant selected | Save rejected |

## 5. Advanced split types

### Exact amounts

- The user assigns an amount to each participant.
- Each amount must be non-negative, unless a different decision is made.
- The sum of the shares must equal the total amount.
- A share equal to zero is allowed by the sample data and must be handled.
- A sum that is lower or higher produces an error and does not save the expense.

### Percentage

- The user assigns a percentage to each participant.
- The sum must be `100%`.
- Percentages are transformed into amounts in the expense's currency.
- Rounding can produce a remainder; it must be reallocated according to the same deterministic rule as equal splits.
- Negative percentages, percentages above `100%`, or a sum other than `100%` are invalid.

### Shares

- The user assigns a number of relative shares to each participant.
- The monetary share is:

  `amount_i = total_amount × shares_i / sum(shares)`

- The sum of the shares must be greater than zero.
- `0` shares is valid only in the `shares` model: the member stays in the split with an amount owed equal to zero. In the other models, a non-participating member is excluded from the split.
- The monetary result must be rounded and reallocated without losing minor units.

### Changing the split type

The final shares and the payer are the canonical data for the balance. `splitType` describes the input and recalculation method. Editing an expense is atomic: the new method and the new set of participants must produce valid shares before the previous state is replaced.

| ID | Behavior | Required decision |
|---|---|---|
| SPL-ADV-01 | Equal → exact | Uses the current shares as editable initial values |
| SPL-ADV-02 | Exact → percentage | Requires valid percentage input; does not silently convert monetary shares into percentages |
| SPL-ADV-03 | Any type → shares | Keeps the current participants until the user explicitly changes them |
| SPL-ADV-04 | Change participants after entry | Removes excluded members and recalculates or requests the shares required for the new set |

## 6. Balance calculation

### Balance sign

We provisionally adopt this convention:

- positive balance: the member is owed money;
- negative balance: the member owes money;
- zero balance: the member is settled.

### Formula for an expense

For an expense `E`:

1. the payer receives a credit equal to the converted amount;
2. each participant receives a debit equal to their own converted share;
3. for each member `m`:

   `balance[m] += paidBy(m, E) - owedBy(m, E)`

If the payer also participates in the split, they receive the total credit and their own debit is subtracted.

### Formula for a settlement

For a payment `from → to`:

```text
balance[from] += settlementAmountConverted
balance[to]   -= settlementAmountConverted
```

The member who pays reduces their own debt; the member who receives reduces their own credit.

### Required derived values

| Derived value | Formula |
|---|---|
| Total spent | sum of expense amounts converted into the group's currency |
| Total paid by a member | sum of expenses whose payer is that member |
| Total owed by a member | sum of shares assigned to that member |
| Net balance | total paid − total owed + settlements paid − settlements received, with the convention above |
| Category total | sum of expenses filtered by category, in the group's currency |
| Category percentage | category total / filtered total × 100 |

If the filtered total is zero, the percentage must not produce `NaN` or infinity: it must be handled as an empty state.

### Checks

- After every addition, edit, or deletion, the balance must update.
- The sum of all balances must remain zero.
- If all balances are zero within the adopted monetary precision, show `All settled up!`.
- The threshold for treating a residual below one minor unit as zero must be explicit.

## 7. Settle up

| ID | Behavior | Rule |
|---|---|---|
| STL-01 | View suggestions | Show members with a positive balance and members with a negative balance |
| STL-02 | Start settlement | Pre-fill a debtor-creditor relationship generated by net balance greedy |
| STL-03 | Record a full payment | Reduce the debt to zero |
| STL-04 | Record a partial payment | Reduce the debt, leaving the residual visible |
| STL-05 | Payment greater than the debt | Reject without modifying state; do not automatically create a reverse credit |
| STL-06 | Payment to oneself | Reject |
| STL-07 | Record a different currency | Convert into the group's currency using the settlement's rate |
| STL-08 | Edit or delete a settlement | Recalculate balances immediately |
| STL-09 | Show the settlement in the timeline | Separate it visually from expenses |

### Pairwise suggestions: net balance greedy

Net balances indicate who is owed and who must pay, but they do not reconstruct the history of the pairs that originated the debt. The first implementation therefore uses net balance greedy: debtors and creditors are traversed in the stable member order and paired for the minimum of the two residuals.

The result is a deterministic settlement proposal, not a historical reconstruction and not a globally optimal solution for the number of transactions.

## 8. Multi-currency

### Conversion

For an amount `x` in the original currency and a rate `r` toward the group's currency:

`converted = round(x × r, group_currency_precision)`

The `round` function and the exact moment of rounding must be unique and shared by expenses, settlements, and reports.

### Behaviors

- Every expense keeps its original amount and currency.
- Amounts with more decimal places than the currency allows are accepted and normalized with `half up` rounding before saving.
- Every expense keeps the rate used at the time of recording.
- The user can explicitly replace a valid rate for an expense, according to the multi-currency requirement.
- The manual override is neither shown nor accepted as an automatic solution to a Frankfurter failure.
- If Frankfurter does not respond, the application uses the local reference file and shows that the rate is a fallback.
- If neither Frankfurter nor the local file contains an applicable rate, the expense is not saved.
- The detail view shows the original amount and the converted amount.
- The balance always uses the group's default currency.
- The minimum required currencies are USD, EUR, GBP, JPY, CAD, AUD, CHF, CNY, INR, and MXN.
- Amounts must use the correct formatting for the currency and locale.

## 9. Categories & filtering

### Categories

- Every expense has a category.
- The predefined categories are: Food & Drink, Transport, Accommodation, Housing, Entertainment, Shopping, Utilities, Groceries, and Other.
- Custom categories belong to the group; there is no global catalog of the user in the vertical slice.
- A custom category must appear in the filters and in the breakdowns.

### Filters

| Filter | Behavior |
|---|---|
| Category | Shows only expenses belonging to the category |
| Date range | Filters by the expense timestamp using the closed interval `[from, to]`; both bounds are included |
| Member | Searches only among the members of the current group and shows the activities in which the member is payer, participant, debtor, or creditor |
| Combined filters | Applies the intersection of the criteria |
| Reset | Removes all filters and restores the timeline |
| No results | Shows an empty state without altering the data |

## 10. Responsive behavior and accessibility

- Every action available on desktop must be reachable on mobile.
- Forms must be usable without zoom.
- Horizontal scrolling must not appear.
- Navigation, filters, modals, and forms must be usable from the keyboard.
- Errors must be associated with the correct field.
- Balance changes must also be communicable to assistive technologies.
- Light and dark mode must maintain WCAG AA contrast.
- The manual theme choice, if implemented, must survive a refresh.

## 11. Landing page

| ID | Behavior | Result |
|---|---|---|
| LAND-01 | View the value proposition | The user understands what the product solves |
| LAND-02 | View feature highlights | The user understands split, balance, and settlement |
| LAND-03 | Activate the primary CTA | The user reaches the demo dashboard |
| LAND-04 | Reload the landing page | No duplicate loading or data loss |
| LAND-05 | Use the landing page on mobile | Layout and CTA remain usable |

The original full-stack `Sign Up` CTA does not belong to the active path. The CTA of the frontend-only path is `Try as a Guest`. The term describes demonstrative entry, not an account or an authorization level.

## 12. Activity feed

Minimum events to record:

- group created, modified, deleted;
- member added, modified, removed;
- expense added, modified, deleted;
- settlement recorded, modified, deleted;
- recurring template created, modified, paused;
- any change to the group's settings.

Every event must have at least a type, a timestamp, a reference to the entity, and enough data for display. In the single-user frontend-only app the actor can be implicit, but the choice must be documented.

## 13. Recurring expenses

| ID | Behavior | Decisions to lock in |
|---|---|---|
| REC-01 | Mark an expense as recurring | Frequency weekly, biweekly, or monthly |
| REC-02 | Generate occurrence | Automatically when the dashboard opens, before the final state is rendered |
| REC-03 | Edit template | Future occurrences only, never the history |
| REC-04 | Pause or stop | Template status and effective date |
| REC-05 | Edit a single occurrence | Local override without mutating the template |
| REC-06 | Avoid duplicates | Template identifier + period; synchronization is idempotent |
| REC-07 | Irregular dates | Uses the last available day of the month and keeps the original day in the template |

## 14. Export & reports

This requirement remains outside the active contract. Do not implement or model its APIs until it is decided whether it enters the first version.

## 15. Performance

Performance becomes verifiable behavior:

- interactive landing page under 2 seconds;
- group loading under 3 seconds;
- expense confirmation under 1 second;
- balance recalculation perceived as immediate;
- smooth scrolling with 50+ expenses;
- no significant layout shift;
- avatars and images do not block the initial render.

These values require measurement, not unit tests alone.

## Minimum mathematical contract to test

### Equal split

For an amount in minor units `A` and `n` participants:

```text
base = floor(A / n)
remainder = A mod n
```

`remainder` participants receive `base + 1`; the others receive `base`. The order of the participants who receive the extra unit must be deterministic and is still to be chosen.

### Sample cases

| Case | Expected result to verify |
|---|---|
| `$100 / 3` | shares that sum to `$100`; example `$33.34 + $33.33 + $33.33` |
| `$24.50 / 4` | `$6.13 + $6.13 + $6.12 + $6.12` |
| `$142.37 / 3` | `$47.46 + $47.46 + $47.45` |
| `$34.99 / 5` | `$7.00 + $7.00 + $7.00 + $7.00 + $6.99` |
| `¥4,850 / 4` | `¥1,213 + ¥1,213 + ¥1,212 + ¥1,212` |
| shares `2:2:1:1` | proportional shares `2/6, 2/6, 1/6, 1/6` after rounding |
| percentage `30:20:30:20` | valid percentages and shares that sum to the total |
| percentage `30:20:30:10` | save rejected because the sum is `90%` |
| exact with an incorrect sum | save rejected |
| partial settlement | the debtor's balance increases and the creditor's balance decreases by the same quantity |
| group with no debts | balances sum to zero and state `All settled up!` |

### Properties to test

1. `sum(equalSplit(amount, members)) === amount`.
2. `sum(exactSplit) === amount` for every valid split.
3. `sum(percentageSplit) === amount` after remainder allocation.
4. `sum(sharesSplit) === amount` after remainder allocation.
5. `sum(groupBalances) === 0` after every valid operation.
6. Adding and then deleting an expense restores the previous balances.
7. Adding and then cancelling a settlement restores the previous balances.
8. Changing the payer keeps the total spent and changes only the distribution of credit.
9. Changing the shares keeps the total amount and changes only the individual debts.
10. Filtering does not modify the domain; it modifies only the displayed projection.

## Incremental test strategy

For every behavior implemented:

1. define the input and the observable result;
2. write the minimum test that fails;
3. implement the simplest rule;
4. verify invariants and edge cases;
5. integrate the rule into the UI;
6. add an interaction test only when the behavior crosses the UI;
7. run the entire suite before the next step.

Recommended order of the first domain tests:

1. amount validation;
2. equal split;
3. exact split;
4. percentage split;
5. shares split;
6. conversion and rounding;
7. balance from one expense;
8. balance from multiple expenses;
9. full and partial settlement;
10. deterministic greedy suggestions;
11. filters and breakdown as pure projections.

## Decisions to validate before code

- future inclusion of Export & reports;
