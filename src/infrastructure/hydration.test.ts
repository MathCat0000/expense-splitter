import { describe, expect, it } from "vitest";
import rawSeed from "../../data/sample-groups.json";
import { calculateBalances } from "../domain/balances";
import { hydrateSeed } from "./hydration";

describe("seed hydration", () => {
  it("normalizes the legacy seed into canonical AppState", () => {
    const state = hydrateSeed(rawSeed);
    const japan = state.groups.find((group) => group.id === "grp_japan_2024");
    const apartment = state.groups.find((group) => group.id === "grp_apt_4b");
    const hotel = japan?.expenses.find((expense) => expense.id === "exp_001");

    expect(state.localUserId).toBe("local_user_seed");
    expect(state.groups).toHaveLength(5);
    expect(state.groups.reduce((sum, group) => sum + group.expenses.length, 0)).toBe(43);
    expect(japan?.referenceCurrency).toBe("USD");
    expect(hotel?.amount).toEqual({ amountMinor: 84000, currency: "JPY" });
    expect(hotel?.categoryId).toBe("category:accommodation");
    expect(hotel?.exchangeRate.value).toBe("0.0067");
    expect(hotel?.shares).toHaveLength(4);
    expect(apartment?.recurringTemplates).toHaveLength(4);
    expect(apartment?.recurrenceOccurrences).toHaveLength(4);
    expect(apartment?.expenses.every((expense) => expense.exchangeRate.source === "seed")).toBe(true);
    expect(() => state.groups.forEach(calculateBalances)).not.toThrow();
  });

  it("rejects an unsupported or malformed seed envelope", () => {
    expect(() => hydrateSeed({})).toThrow();
    expect(() => hydrateSeed({ schemaVersion: 99 })).toThrow();
  });
});
