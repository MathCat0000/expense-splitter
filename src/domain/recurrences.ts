import type {
  Expense,
  ExpenseShare,
  Group,
  RecurrenceOccurrence,
  RecurrenceRule,
  RecurringTemplate,
} from "./types";
import {
  splitByPercentage,
  splitByShares,
  splitExactly,
  splitEqually,
} from "./splits";

function isoDate(value: Date): string {
  return value.toISOString();
}

function addDays(value: Date, days: number): Date {
  const next = new Date(value);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

function scheduledDates(
  rule: RecurrenceRule,
  startDate: string,
  endDate: Date,
): Date[] {
  const start = new Date(startDate);
  if (Number.isNaN(start.getTime())) {
    throw new Error(`Invalid recurrence start date: ${startDate}`);
  }

  const dates: Date[] = [];
  if (rule.frequency === "weekly" || rule.frequency === "biweekly") {
    const interval = rule.frequency === "weekly" ? 7 : 14;
    let cursor = start;
    while (cursor <= endDate) {
      dates.push(cursor);
      cursor = addDays(cursor, interval);
    }
    return dates;
  }

  let year = start.getUTCFullYear();
  let month = start.getUTCMonth();
  while (true) {
    const day = Math.min(rule.dayOfMonth, daysInMonth(year, month));
    const cursor = new Date(Date.UTC(
      year,
      month,
      day,
      start.getUTCHours(),
      start.getUTCMinutes(),
      start.getUTCSeconds(),
    ));
    if (cursor > endDate) {
      break;
    }
    if (cursor >= start) {
      dates.push(cursor);
    }
    month += 1;
    if (month === 12) {
      year += 1;
      month = 0;
    }
  }
  return dates;
}

function sharesForTemplate(template: RecurringTemplate): ExpenseShare[] {
  const { split, amount } = template.prototype;
  switch (split.type) {
    case "equal":
      return splitEqually(amount.amountMinor, split.participantIds);
    case "exact":
      return splitExactly(amount.amountMinor, split.entries);
    case "percentage":
      return splitByPercentage(amount.amountMinor, split.entries);
    case "shares":
      return splitByShares(amount.amountMinor, split.entries);
  }
}

function occurrenceKey(templateId: string, scheduledDate: string): string {
  return `${templateId}:${scheduledDate.slice(0, 10)}`;
}

function createExpense(
  group: Group,
  template: RecurringTemplate,
  occurrenceId: string,
  scheduledDate: string,
  createdAt: string,
): Expense {
  return {
    id: `expense:${occurrenceKey(template.id, scheduledDate)}`,
    description: template.prototype.description,
    amount: template.prototype.amount,
    occurredAt: scheduledDate,
    createdAt,
    paidBy: template.prototype.paidBy,
    shares: sharesForTemplate(template),
    split: template.prototype.split,
    categoryId: template.prototype.categoryId,
    exchangeRate: template.prototype.exchangeRate,
    notes: template.prototype.notes,
    recurrenceOccurrenceId: occurrenceId,
  };
}

export function generateDueRecurrences(
  group: Group,
  now = new Date(),
): Group {
  const createdAt = isoDate(now);
  const existingKeys = new Set(
    group.recurrenceOccurrences.map((occurrence) =>
      occurrenceKey(occurrence.templateId, occurrence.scheduledDate),
    ),
  );
  const addedExpenses: Expense[] = [];
  const addedOccurrences: RecurrenceOccurrence[] = [];

  for (const template of group.recurringTemplates) {
    if (template.status !== "active") {
      continue;
    }

    const effectiveEnd = template.endDate
      ? new Date(Math.min(now.getTime(), new Date(template.endDate).getTime()))
      : now;
    for (const date of scheduledDates(template.rule, template.startDate, effectiveEnd)) {
      const scheduledDate = isoDate(date);
      const key = occurrenceKey(template.id, scheduledDate);
      if (existingKeys.has(key)) {
        continue;
      }
      const occurrenceId = `occurrence:${key}`;
      addedOccurrences.push({
        id: occurrenceId,
        templateId: template.id,
        scheduledDate,
        expenseId: `expense:${key}`,
        status: "generated",
      });
      addedExpenses.push(createExpense(group, template, occurrenceId, scheduledDate, createdAt));
      existingKeys.add(key);
    }
  }

  if (addedExpenses.length === 0) {
    return group;
  }

  return {
    ...group,
    expenses: [...group.expenses, ...addedExpenses],
    recurrenceOccurrences: [...group.recurrenceOccurrences, ...addedOccurrences],
  };
}
