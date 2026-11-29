import Big from "big.js";
import { convertMoney } from "../domain/currency";
import type {
  CategoryId,
  Expense,
  Group,
  MemberId,
  Settlement,
} from "../domain/types";

export interface ExpenseFilters {
  categoryId?: CategoryId;
  from?: string;
  to?: string;
  memberId?: MemberId;
}

export type TimelineEntry =
  | { kind: "expense"; item: Expense }
  | { kind: "settlement"; item: Settlement };

export interface CategoryBreakdown {
  categoryId: CategoryId;
  amountMinor: number;
  percentage: number;
}

function dayStart(value: string): string {
  return value.length === 10 ? `${value}T00:00:00.000Z` : value;
}

function dayEnd(value: string): string {
  return value.length === 10 ? `${value}T23:59:59.999Z` : value;
}

function includesMember(expense: Expense, memberId: MemberId): boolean {
  return (
    expense.paidBy === memberId ||
    expense.shares.some((share) => share.memberId === memberId)
  );
}

export function selectFilteredExpenses(
  group: Group,
  filters: ExpenseFilters,
): Expense[] {
  return group.expenses.filter((expense) => {
    if (filters.categoryId && expense.categoryId !== filters.categoryId) {
      return false;
    }

    if (filters.from && expense.occurredAt < dayStart(filters.from)) {
      return false;
    }

    if (filters.to && expense.occurredAt > dayEnd(filters.to)) {
      return false;
    }

    if (filters.memberId && !includesMember(expense, filters.memberId)) {
      return false;
    }

    return true;
  });
}

export function selectTimeline(
  group: Group,
  filters: ExpenseFilters = {},
): TimelineEntry[] {
  const filteredExpenseIds = new Set(
    selectFilteredExpenses(group, filters).map((expense) => expense.id),
  );
  const entries: TimelineEntry[] = [
    ...group.expenses
      .filter((expense) => filteredExpenseIds.has(expense.id))
      .map((item) => ({ kind: "expense" as const, item })),
    ...group.settlements
      .filter((settlement) => {
        if (filters.from && settlement.occurredAt < dayStart(filters.from)) {
          return false;
        }
        if (filters.to && settlement.occurredAt > dayEnd(filters.to)) {
          return false;
        }
        if (
          filters.memberId &&
          settlement.from !== filters.memberId &&
          settlement.to !== filters.memberId
        ) {
          return false;
        }
        return true;
      })
      .map((item) => ({ kind: "settlement" as const, item })),
  ];

  return entries.sort((left, right) => {
    const dateOrder = right.item.occurredAt.localeCompare(left.item.occurredAt);
    if (dateOrder !== 0) {
      return dateOrder;
    }
    return right.item.id.localeCompare(left.item.id);
  });
}

export function selectCategoryBreakdown(
  group: Group,
  filters: ExpenseFilters = {},
): CategoryBreakdown[] {
  const expenses = selectFilteredExpenses(group, filters);
  const totals = new Map<CategoryId, number>();
  for (const expense of expenses) {
    const converted = convertMoney(
      expense.amount,
      group.referenceCurrency,
      expense.exchangeRate.value,
    );
    totals.set(
      expense.categoryId,
      (totals.get(expense.categoryId) ?? 0) + converted.amountMinor,
    );
  }

  const grandTotal = [...totals.values()].reduce(
    (sum, amountMinor) => sum.plus(amountMinor),
    new Big(0),
  );

  return [...totals.entries()]
    .map(([categoryId, amountMinor]) => ({
      categoryId,
      amountMinor,
      percentage: grandTotal.eq(0)
        ? 0
        : Number(new Big(amountMinor).div(grandTotal).times(100).toFixed(2)),
    }))
    .sort((left, right) => right.amountMinor - left.amountMinor);
}

export function selectActiveMembers(group: Group) {
  return group.members.filter((member) => !member.archived);
}

export function selectMember(group: Group, memberId: MemberId) {
  return group.members.find((member) => member.id === memberId);
}
