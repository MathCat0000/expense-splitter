# Domain model — Expense Splitter

## Purpose

This document defines the conceptual shape of the domain before the TypeScript types.

It distinguishes:

1. entities with identity and a lifecycle;
2. value objects defined by their value;
3. alternative types with different rules;
4. persisted state;
5. derived projections that are not persisted.

It does not define React components and does not replace runtime validation.

## Representation principles

- Identity is always a stable ID, never a displayed name.
- Relationships between entities use IDs, not nested copies of the objects.
- Internal amounts use integer minor units.
- Rates are validated decimal values, not floating-point numbers used directly in calculations.
- Derived data is recalculated and does not become a persisted source.
- Persisted objects must be JSON-serializable.
- Rules that change the shape of the split are represented as a discriminated union.

## State layers

```text
JSON seed / localStorage
        ↓ parse + runtime validation + normalization
canonical domain state
        ↓ pure selectors
derived read models
        ↓ React
UI state and components
```

## Main entities

### LocalUser

Represents the local identity of the mock, not an authenticated account.

Conceptual properties:

- `id`: stable identity in the local installation;
- any local preferences, if they do not belong directly to `AppState`.

Possession of the identity does not constitute server-side security.

### Group

It is the aggregate root of the domain. It contains or governs:

- members;
- group categories;
- expenses;
- settlements;
- templates and recurring occurrences;
- activity events;
- reference currency.

Properties:

- `id`;
- `name`;
- `description`;
- `referenceCurrency`;
- `createdAt`;
- `ownerId`;
- collections of child entities.

A group can be created without members.

Administrative rule:

```text
canDeleteGroup(localUserId, group) =
  group.ownerId === localUserId
```

### Member

Represents a person in the group.

Properties:

- stable `id`;
- `displayName`;
- `email?`;
- `avatarColor`;
- `archived`;
- `localUserId?`, when the member is linked to the local identity.

Rules:

- two members can have the same name;
- archiving does not remove historical references;
- archiving is valid only with a balance equal to zero;
- reactivation is not provided in the first version;
- an archived member cannot be selected for new expenses or settlements.

### Category

It is a category belonging to the group.

Conceptual properties:

- `id`;
- `groupId` or containment in the group;
- `name`;
- `kind`: predefined or custom;
- optional icon or color.

Predefined categories may come from a static catalog; custom categories are persisted within the group's scope.

An expense keeps a reference to the category, not a free copy of the name.

### Expense

Represents an expense recorded in the group.

Properties:

- `id`;
- description;
- original amount;
- original currency;
- event timestamp;
- creation/modification timestamp, if needed for secondary ordering;
- `paidBy`: payer ID;
- final shares owed;
- split definition used to create or modify them;
- `categoryId`;
- conversion-rate snapshot;
- optional notes;
- reference to the recurring occurrence, when applicable.

The balance uses the final shares; it does not recompute history from `splitType` alone.

An expense is linked to a member if the member is the payer or appears in the shares, including with a zero share.

### ExpenseShare

It is a child record of the expense, not an autonomous entity.

Properties:

- `memberId`;
- amount owed in the expense's original currency.

In the `shares` model, a person can have `shares = 0` and remain explicitly in the split.

### Settlement

Represents a payment recorded between two members.

Properties:

- `id`;
- `from`: member who pays;
- `to`: member who receives;
- original amount;
- currency;
- timestamp;
- snapshot of the rate used for the conversion.

Invariants:

- `from !== to`;
- amount at least equal to one minor unit;
- amount not greater than the payer's available debt;
- both members belong to the group.

### RecurringTemplate

Represents a future rule, not an expense that has already occurred.

Properties:

- `id`;
- owning group;
- expense prototype;
- rule `weekly`, `biweekly`, or `monthly`;
- start date;
- optional end date;
- status `active`, `paused`, or `ended`.

### RecurrenceOccurrence

Represents the association between a rule and a generated expense.

Properties:

- `id`;
- `templateId`;
- scheduled date;
- generated `expenseId`;
- status `generated` or `cancelled`.

A `templateId + period` pair can generate only one occurrence.

### ActivityEvent

It is an immutable record of the change timeline.

Examples of events:

- group created or modified;
- member added or archived;
- expense created, modified, or deleted;
- settlement recorded, modified, or deleted;
- recurring template created, modified, or paused.

Minimum properties:

- `id`;
- discriminated event type;
- timestamp;
- reference to the group;
- reference to the involved entity;
- optional local actor.

## Value objects

### CurrencyCode

Currency code supported by the domain.

### Money

```text
Money = {
  amountMinor: safe integer,
  currency: CurrencyCode
}
```

### ExchangeRateSnapshot

```text
ExchangeRateSnapshot = {
  baseCurrency,
  quoteCurrency,
  decimalValue,
  capturedAt,
  source
}
```

`source` distinguishes at least API, local fallback, explicit override, and seed.

### DateRange

```text
DateRange = {
  from: timestamp,
  to: timestamp
}
```

The filter uses the closed interval:

```text
from <= timestamp && timestamp <= to
```

### SplitDefinition

It is a discriminated union:

```text
EqualDefinition
ExactDefinition
PercentageDefinition
SharesDefinition
```

The definition is used for editing; the final shares are used for the balance.

## Persisted state

### AppState

```text
AppState = {
  localUserId,
  groups,
  preferences?
}
```

### StorageEnvelope

```text
StorageEnvelope = {
  schemaVersion,
  savedAt,
  state: AppState
}
```

## Derived projections

These data are not persisted entities:

- `MemberBalance`;
- filtered timeline list;
- `CategoryBreakdown`;
- `SettlementSuggestion`;
- total spent;
- total owed;
- percentages per category;
- `All settled up!` state.

## Relationships

```mermaid
flowchart TD
  U[LocalUser] -->|owns| G[Group]
  G --> M[Member]
  G --> C[Category]
  G --> E[Expense]
  G --> S[Settlement]
  G --> RT[RecurringTemplate]
  RT --> RO[RecurrenceOccurrence]
  RO --> E
  E --> ES[ExpenseShare]
  ES --> M
  E --> C
  E --> R[ExchangeRateSnapshot]
  S --> R
  G --> A[ActivityEvent]
  E -.-> B[Derived Balance]
  S -.-> B
```

## Global invariants

1. IDs are unique within the intended scope.
2. Every reference to a member resolves a member of the same group.
3. Every expense has a single payer.
4. Every valid expense has at least one participant.
5. The final shares sum to the expense's original amount.
6. An expense with `shares = 0` keeps the member in the split only in the `shares` model.
7. A member with a non-zero balance cannot be archived.
8. A settlement cannot exceed the payer's available debt.
9. The sum of the group's balances is zero within the adopted monetary precision.
10. The same recurring occurrence is not generated twice.
11. Derived projections do not modify the canonical state.

## Subsequent technical decisions

This model is sufficient to start the TypeScript contract, but the following still need to be specified:

- whether predefined categories are materialized in groups or resolved from a static catalog;
- rules for renaming or deleting custom categories;
- exact structure of the `RecurringTemplate` prototype;
- complete union of `ActivityEvent`;
- optional secondary timestamp `createdAt` in addition to `occurredAt`.
