import { describe, expect, it } from "vitest";
import rawSeed from "../../data/sample-groups.json";
import { calculateBalances } from "../domain/balances";
import { hydrateSeed } from "../infrastructure/hydration";
import { appReducer, type AppAction } from "./reducer";

function seededState() {
  return hydrateSeed(rawSeed);
}

describe("application reducer", () => {
  it("adds an expense without mutating the previous state", () => {
    const state = seededState();
    const group = state.groups[0];
    const expense = group.expenses[0];
    const action: AppAction = {
      type: "expense/added",
      groupId: group.id,
      expense: { ...expense, id: "expense-new" },
    };

    const next = appReducer(state, action);

    expect(next).not.toBe(state);
    expect(next.groups[0].expenses).toHaveLength(group.expenses.length + 1);
    expect(state.groups[0].expenses).toHaveLength(group.expenses.length);
  });

  it("rejects a settlement greater than the payer debt", () => {
    const state = seededState();
    const group = state.groups.find((item) => item.id === "grp_camping")!;
    const balances = calculateBalances(group);
    const debtor = balances.find((balance) => balance.amountMinor < 0)!;
    const creditor = balances.find((balance) => balance.amountMinor > 0)!;
    const action: AppAction = {
      type: "settlement/added",
      groupId: group.id,
      settlement: {
        id: "settlement-invalid",
        from: debtor.memberId,
        to: creditor.memberId,
        amount: { amountMinor: Math.abs(debtor.amountMinor) + 1, currency: group.referenceCurrency },
        occurredAt: "2026-10-10T00:00:00.000Z",
        createdAt: "2026-10-10T00:00:00.000Z",
        exchangeRate: {
          baseCurrency: group.referenceCurrency,
          quoteCurrency: group.referenceCurrency,
          value: "1",
          capturedAt: "2026-10-10T00:00:00.000Z",
          source: "manual-override",
        },
      },
    };

    expect(() => appReducer(state, action)).toThrow();
  });

  it("archives only members whose balance is zero", () => {
    const state = seededState();
    const group = state.groups.find((item) => item.id === "grp_birthday")!;
    const zeroBalanceMember = group.members.find(
      (member) => calculateBalances(group).find((balance) => balance.memberId === member.id)?.amountMinor === 0,
    );

    if (!zeroBalanceMember) {
      throw new Error("Fixture needs a zero-balance member");
    }

    const next = appReducer(state, {
      type: "member/archived",
      groupId: group.id,
      memberId: zeroBalanceMember.id,
    });

    expect(next.groups.find((item) => item.id === group.id)?.members.find(
      (member) => member.id === zeroBalanceMember.id,
    )?.archived).toBe(true);
  });

  it("changes theme without changing group data", () => {
    const state = seededState();
    const next = appReducer(state, { type: "preferences/theme-set", theme: "dark" });

    expect(next.preferences.theme).toBe("dark");
    expect(next.groups).toEqual(state.groups);
  });

  it("changes the group currency once and rewrites historical conversion snapshots", () => {
    const state = seededState();
    const group = state.groups.find((item) => item.id === "grp_camping")!;
    const next = appReducer(state, {
      type: "group/currency-changed",
      groupId: group.id,
      currency: "EUR",
      exchangeRate: "0.9",
      capturedAt: "2026-10-10T00:00:00.000Z",
    });
    const changed = next.groups.find((item) => item.id === group.id)!;

    expect(changed.referenceCurrency).toBe("EUR");
    expect(changed.currencyChangeCount).toBe(1);
    expect(changed.expenses[0].exchangeRate.quoteCurrency).toBe("EUR");
    expect(() => appReducer(next, {
      type: "group/currency-changed",
      groupId: group.id,
      currency: "USD",
      exchangeRate: "1.1",
      capturedAt: "2026-10-11T00:00:00.000Z",
    })).toThrow();
  });

  it("records the first occurrence when a new expense becomes recurring", () => {
    const state = seededState();
    const group = state.groups[0];
    const expense = group.expenses[0];
    const templateId = `recurring:${expense.id}`;
    const next = appReducer(state, {
      type: "recurring/template-created",
      groupId: group.id,
      template: {
        id: templateId,
        prototype: {
          description: expense.description,
          amount: expense.amount,
          paidBy: expense.paidBy,
          split: expense.split,
          exchangeRate: expense.exchangeRate,
          categoryId: expense.categoryId,
        },
        rule: { frequency: "monthly", dayOfMonth: 18, invalidDayPolicy: "last-day" },
        startDate: expense.occurredAt,
        status: "active",
      },
    });

    expect(next.groups[0].recurrenceOccurrences.some((occurrence) => occurrence.templateId === templateId)).toBe(true);
  });

  it("adds a group-local custom category and can pause a recurring template", () => {
    const state = seededState();
    const group = state.groups.find((item) => item.id === "grp_apt_4b")!;
    const withCategory = appReducer(state, {
      type: "category/added",
      groupId: group.id,
      category: { id: "category:pet", name: "Pet care", kind: "custom" },
    });
    const template = group.recurringTemplates[0];
    const paused = appReducer(withCategory, {
      type: "recurring/status-set",
      groupId: group.id,
      templateId: template.id,
      status: "paused",
    });

    expect(paused.groups.find((item) => item.id === group.id)?.categories.some((category) => category.id === "category:pet")).toBe(true);
    expect(paused.groups.find((item) => item.id === group.id)?.recurringTemplates.find((item) => item.id === template.id)?.status).toBe("paused");
  });
});
