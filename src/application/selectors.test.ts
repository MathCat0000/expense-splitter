import { describe, expect, it } from "vitest";
import rawSeed from "../../data/sample-groups.json";
import { hydrateSeed } from "../infrastructure/hydration";
import {
  selectCategoryBreakdown,
  selectFilteredExpenses,
  selectTimeline,
} from "./selectors";

describe("derived application selectors", () => {
  it("filters by category, closed date range, and member without changing the group", () => {
    const state = hydrateSeed(rawSeed);
    const group = state.groups.find((item) => item.id === "grp_camping")!;
    const original = JSON.stringify(group);
    const memberId = group.members[0].id;
    const categoryId = group.expenses.find((expense) => expense.paidBy === memberId)!.categoryId;

    const filtered = selectFilteredExpenses(group, {
      categoryId,
      from: "2024-03-01",
      to: "2024-03-31",
      memberId,
    });

    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered.every((expense) => expense.paidBy === memberId || expense.shares.some((share) => share.memberId === memberId))).toBe(true);
    expect(JSON.stringify(group)).toBe(original);
  });

  it("filters settlements by the same date and member semantics and sorts the timeline", () => {
    const state = hydrateSeed(rawSeed);
    const group = state.groups.find((item) => item.id === "grp_camping")!;
    const memberId = group.members[0].id;
    const timeline = selectTimeline(group, { memberId, from: "2024-03-01", to: "2024-03-31" });

    expect(timeline.length).toBeGreaterThan(0);
    expect(timeline.every((entry) =>
      entry.kind === "expense"
        ? entry.item.paidBy === memberId || entry.item.shares.some((share) => share.memberId === memberId)
        : entry.item.from === memberId || entry.item.to === memberId,
    )).toBe(true);
    expect(timeline.map((entry) => entry.item.occurredAt)).toEqual(
      [...timeline].map((entry) => entry.item.occurredAt).sort((left, right) => right.localeCompare(left)),
    );
  });

  it("builds category totals in the group's reference currency", () => {
    const state = hydrateSeed(rawSeed);
    const group = state.groups.find((item) => item.id === "grp_camping")!;
    const breakdown = selectCategoryBreakdown(group);
    const categoryTotal = breakdown.reduce((sum, item) => sum + item.amountMinor, 0);

    expect(categoryTotal).toBe(
      group.expenses.reduce((sum, expense) => {
        const rate = Number(expense.exchangeRate.value);
        return sum + Math.round(expense.amount.amountMinor * rate);
      }, 0),
    );
    expect(breakdown.reduce((sum, item) => sum + item.percentage, 0)).toBeCloseTo(100, 1);
  });
});
