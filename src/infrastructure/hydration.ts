import { normalizeAmountInput, toMinor } from "../domain/money";
import { splitExactly } from "../domain/splits";
import type {
  ActivityEvent,
  AppState,
  Category,
  CurrencyCode,
  Expense,
  ExpenseShare,
  Group,
  Member,
  RecurrenceOccurrence,
  RecurrenceRule,
  RecurringTemplate,
  SplitDefinition,
  Settlement,
} from "../domain/types";

const SUPPORTED_CURRENCIES: readonly CurrencyCode[] = [
  "USD",
  "EUR",
  "GBP",
  "JPY",
  "CAD",
  "AUD",
  "CHF",
  "CNY",
  "INR",
  "MXN",
];

const PREDEFINED_CATEGORIES = [
  "Food & Drink",
  "Transport",
  "Accommodation",
  "Housing",
  "Entertainment",
  "Shopping",
  "Utilities",
  "Groceries",
  "Other",
] as const;

type RecordValue = Record<string, unknown>;
type RawAmount = string | number;

function asRecord(value: unknown, label: string): RecordValue {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${label} must be an object`);
  }

  return value as RecordValue;
}

function asArray(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new Error(`${label} must be an array`);
  }

  return value;
}

function requiredString(record: RecordValue, key: string, label: string): string {
  const value = record[key];

  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${label}.${key} must be a non-empty string`);
  }

  return value;
}

function optionalString(record: RecordValue, key: string): string | undefined {
  const value = record[key];

  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== "string") {
    throw new Error(`${key} must be a string`);
  }

  return value;
}

function rawAmount(value: unknown, label: string): RawAmount {
  if (
    (typeof value !== "number" && typeof value !== "string") ||
    (typeof value === "number" && !Number.isFinite(value))
  ) {
    throw new Error(`${label} must be a finite number or decimal string`);
  }

  return value;
}

function currency(value: unknown, label: string): CurrencyCode {
  if (
    typeof value !== "string" ||
    !SUPPORTED_CURRENCIES.includes(value as CurrencyCode)
  ) {
    throw new Error(`${label} must be a supported currency`);
  }

  return value as CurrencyCode;
}

function numberValue(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number`);
  }

  return value;
}

function categoryId(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  return `category:${slug || "other"}`;
}

function buildCategories(expenses: readonly RecordValue[]): Category[] {
  const names = new Set<string>(PREDEFINED_CATEGORIES);

  for (const expense of expenses) {
    const name = expense.category;

    if (typeof name === "string" && name.trim().length > 0) {
      names.add(name);
    }
  }

  return [...names].map((name) => ({
    id: categoryId(name),
    name,
    kind: PREDEFINED_CATEGORIES.includes(name as (typeof PREDEFINED_CATEGORIES)[number])
      ? "predefined"
      : "custom",
  }));
}

function buildSplitDefinition(
  splitType: unknown,
  rawSplits: readonly RecordValue[],
  currencyCode: CurrencyCode,
): { definition: SplitDefinition; shares: ExpenseShare[] } {
  if (rawSplits.length === 0) {
    throw new Error("An expense must contain at least one split entry");
  }

  const shares = rawSplits.map((split, index) => ({
    memberId: requiredString(split, "memberId", `splits[${index}]`),
    owedAmountMinor: toMinor(
      rawAmount(split.amount, `splits[${index}].amount`),
      currencyCode,
    ),
  }));

  switch (splitType) {
    case "equal":
      return {
        definition: {
          type: "equal",
          participantIds: shares.map((share) => share.memberId),
        },
        shares,
      };
    case "exact":
      return {
        definition: {
          type: "exact",
          entries: shares.map((share) => ({
            memberId: share.memberId,
            amountMinor: share.owedAmountMinor,
          })),
        },
        shares,
      };
    case "percentage":
      return {
        definition: {
          type: "percentage",
          entries: rawSplits.map((split, index) => ({
            memberId: requiredString(split, "memberId", `splits[${index}]`),
            percentage: String(split.percentage),
          })),
        },
        shares,
      };
    case "shares":
      return {
        definition: {
          type: "shares",
          entries: rawSplits.map((split, index) => ({
            memberId: requiredString(split, "memberId", `splits[${index}]`),
            shares: numberValue(split.shares, `splits[${index}].shares`),
          })),
        },
        shares,
      };
    default:
      throw new Error(`Unsupported split type: ${String(splitType)}`);
  }
}

function normalizeExpense(
  rawExpense: RecordValue,
  groupCurrency: CurrencyCode,
  categories: readonly Category[],
): Expense {
  const id = requiredString(rawExpense, "id", "expense");
  const currencyCode = currency(rawExpense.currency, `expense ${id}`);
  const occurredAt = requiredString(rawExpense, "date", `expense ${id}`);
  const amount = normalizeAmountInput(
    rawAmount(rawExpense.amount, `expense ${id}.amount`),
    currencyCode,
  );
  const rawSplits = asArray(rawExpense.splits, `expense ${id}.splits`).map((split, index) =>
    asRecord(split, `expense ${id}.splits[${index}]`),
  );
  const { definition, shares } = buildSplitDefinition(
    rawExpense.splitType,
    rawSplits,
    currencyCode,
  );
  const canonicalShares = splitExactly(amount.amountMinor, shares.map((share) => ({
    memberId: share.memberId,
    amountMinor: share.owedAmountMinor,
  })));
  const categoryName =
    typeof rawExpense.category === "string" ? rawExpense.category : "Other";
  const category = categories.find((item) => item.name === categoryName) ?? categories[0];
  const exchangeRate = String(rawExpense.exchangeRate ?? "1");

  if (!category) {
    throw new Error(`Expense ${id} has no category`);
  }

  return {
    id,
    description: requiredString(rawExpense, "description", `expense ${id}`),
    amount,
    occurredAt,
    createdAt: occurredAt,
    paidBy: requiredString(rawExpense, "paidBy", `expense ${id}`),
    shares: canonicalShares,
    split: definition,
    categoryId: category.id,
    exchangeRate: {
      baseCurrency: currencyCode,
      quoteCurrency: groupCurrency,
      value: exchangeRate,
      capturedAt: occurredAt,
      source: "seed",
    },
    notes: optionalString(rawExpense, "notes"),
  };
}

function normalizeSettlement(
  rawSettlement: RecordValue,
  groupCurrency: CurrencyCode,
): Settlement {
  const id = requiredString(rawSettlement, "id", "settlement");
  const currencyCode = currency(rawSettlement.currency, `settlement ${id}`);
  const occurredAt = requiredString(rawSettlement, "date", `settlement ${id}`);

  return {
    id,
    from: requiredString(rawSettlement, "from", `settlement ${id}`),
    to: requiredString(rawSettlement, "to", `settlement ${id}`),
    amount: normalizeAmountInput(
      rawAmount(rawSettlement.amount, `settlement ${id}.amount`),
      currencyCode,
    ),
    occurredAt,
    createdAt: occurredAt,
    exchangeRate: {
      baseCurrency: currencyCode,
      quoteCurrency: groupCurrency,
      value: String(rawSettlement.exchangeRate ?? "1"),
      capturedAt: occurredAt,
      source: "seed",
    },
  };
}

function recurrenceRule(
  recurring: unknown,
  occurredAt: string,
): RecurrenceRule | undefined {
  if (recurring === undefined) {
    return undefined;
  }

  const date = new Date(occurredAt);

  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid recurring expense date: ${occurredAt}`);
  }

  switch (recurring) {
    case "weekly":
      return { frequency: "weekly", weekday: date.getUTCDay() };
    case "biweekly":
      return { frequency: "biweekly", weekday: date.getUTCDay() };
    case "monthly":
      return {
        frequency: "monthly",
        dayOfMonth: date.getUTCDate(),
        invalidDayPolicy: "last-day",
      };
    default:
      throw new Error(`Unsupported recurrence: ${String(recurring)}`);
  }
}

function buildRecurrences(
  rawExpenses: readonly RecordValue[],
  expenses: readonly Expense[],
): {
  templates: RecurringTemplate[];
  occurrences: RecurrenceOccurrence[];
} {
  const templates: RecurringTemplate[] = [];
  const occurrences: RecurrenceOccurrence[] = [];

  rawExpenses.forEach((rawExpense, index) => {
    const rule = recurrenceRule(rawExpense.recurring, expenses[index].occurredAt);

    if (!rule) {
      return;
    }

    const expense = expenses[index];
    const templateId = `recurring:${expense.id}`;
    const occurrenceId = `occurrence:${expense.id}`;

    templates.push({
      id: templateId,
      prototype: {
        description: expense.description,
        amount: expense.amount,
        paidBy: expense.paidBy,
        split: expense.split,
        exchangeRate: expense.exchangeRate,
        categoryId: expense.categoryId,
        notes: expense.notes,
      },
      rule,
      startDate: expense.occurredAt,
      status: "active",
    });
    occurrences.push({
      id: occurrenceId,
      templateId,
      scheduledDate: expense.occurredAt,
      expenseId: expense.id,
      status: "generated",
    });
    expense.recurrenceOccurrenceId = occurrenceId;
  });

  return { templates, occurrences };
}

function normalizeMember(rawMember: unknown, index: number): Member {
  const member = asRecord(rawMember, `member[${index}]`);

  return {
    id: requiredString(member, "id", `member[${index}]`),
    name: requiredString(member, "name", `member[${index}]`),
    email: optionalString(member, "email"),
    avatarColor: requiredString(member, "avatarColor", `member[${index}]`),
    archived: member.archived === true,
    localUserId: optionalString(member, "localUserId"),
  };
}

function normalizeGroup(rawGroup: unknown, localUserId: string): Group {
  const group = asRecord(rawGroup, "group");
  const id = requiredString(group, "id", "group");
  const groupCurrency = currency(
    group.referenceCurrency ?? group.currency,
    `group ${id}.currency`,
  );
  const rawExpenses = asArray(group.expenses, `group ${id}.expenses`).map((expense, index) =>
    asRecord(expense, `group ${id}.expenses[${index}]`),
  );
  const categories = buildCategories(rawExpenses);
  const expenses = rawExpenses.map((expense) =>
    normalizeExpense(expense, groupCurrency, categories),
  );
  const rawSettlements = asArray(group.settlements ?? [], `group ${id}.settlements`).map(
    (settlement, index) => asRecord(settlement, `group ${id}.settlements[${index}]`),
  );
  const recurrences = buildRecurrences(rawExpenses, expenses);
  const activity: ActivityEvent[] = [];

  return {
    id,
    name: requiredString(group, "name", `group ${id}`),
    description: typeof group.description === "string" ? group.description : "",
    referenceCurrency: groupCurrency,
    currencyChangeCount: 0,
    createdAt: requiredString(group, "createdAt", `group ${id}`),
    ownerId: typeof group.ownerId === "string" ? group.ownerId : localUserId,
    members: asArray(group.members, `group ${id}.members`).map(normalizeMember),
    categories,
    expenses,
    settlements: rawSettlements.map((settlement) =>
      normalizeSettlement(settlement, groupCurrency),
    ),
    recurringTemplates: recurrences.templates,
    recurrenceOccurrences: recurrences.occurrences,
    activity,
  };
}

export function hydrateSeed(input: unknown): AppState {
  const envelope = asRecord(input, "seed envelope");

  if (envelope.schemaVersion !== 1) {
    throw new Error("Unsupported seed schema version");
  }

  const state = asRecord(envelope.state, "seed state");
  const localUserId = requiredString(state, "localUserId", "seed state");
  const rawGroups = asArray(state.groups, "seed state.groups");

  return {
    localUserId,
    groups: rawGroups.map((group) => normalizeGroup(group, localUserId)),
    preferences: { theme: "light" },
  };
}
