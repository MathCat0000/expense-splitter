import { describe, expect, it } from "vitest";
import rawSeed from "../../data/sample-groups.json";
import { hydrateSeed } from "../infrastructure/hydration";
import { generateDueRecurrences } from "./recurrences";

describe("recurrence generation", () => {
  it("generates missing monthly occurrences with last-day handling and stays idempotent", () => {
    const state = hydrateSeed(rawSeed);
    const group = state.groups.find((item) => item.id === "grp_apt_4b")!;
    const before = group.expenses.length;
    const sourceTemplate = group.recurringTemplates[0];
    const groupWithDay31 = {
      ...group,
      recurringTemplates: [
        ...group.recurringTemplates,
        {
          ...sourceTemplate,
          id: "recurring:day31",
          startDate: "2024-01-31T09:00:00.000Z",
          rule: { frequency: "monthly" as const, dayOfMonth: 31, invalidDayPolicy: "last-day" as const },
        },
      ],
    };
    const first = generateDueRecurrences(groupWithDay31, new Date("2024-04-30T23:59:59.000Z"));
    const second = generateDueRecurrences(first, new Date("2024-04-30T23:59:59.000Z"));

    expect(first.expenses.length).toBeGreaterThan(before);
    expect(first.expenses.some((expense) => expense.occurredAt.startsWith("2024-02-29"))).toBe(true);
    expect(second.expenses.length).toBe(first.expenses.length);
    expect(second.recurrenceOccurrences.length).toBe(first.recurrenceOccurrences.length);
  });

  it("does not mutate the source group when generating due occurrences", () => {
    const state = hydrateSeed(rawSeed);
    const group = state.groups.find((item) => item.id === "grp_apt_4b")!;
    const before = group.expenses.length;
    generateDueRecurrences(group, new Date("2024-04-30T23:59:59.000Z"));

    expect(group.expenses.length).toBe(before);
  });
});
