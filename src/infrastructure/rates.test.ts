import { beforeEach, describe, expect, it } from "vitest";
import { clearRateCache, resolveExchangeRate } from "./rates";

describe("exchange-rate provider", () => {
  beforeEach(() => clearRateCache());

  it("uses Frankfurter first and stores the resolved pair in memory", async () => {
    let calls = 0;
    const fetchImpl: typeof fetch = async (input) => {
      calls += 1;
      expect(String(input)).toContain("/rate/usd/eur");
      return new Response(JSON.stringify({
        date: "2026-10-09",
        base: "USD",
        quote: "EUR",
        rate: 0.86,
      }), { status: 200 });
    };

    const first = await resolveExchangeRate("USD", "EUR", undefined, { fetchImpl });
    const second = await resolveExchangeRate("USD", "EUR", undefined, { fetchImpl });

    expect(first.snapshot.source).toBe("frankfurter");
    expect(second.snapshot.source).toBe("cache");
    expect(calls).toBe(1);
  });

  it("falls back to the local reference file when the API fails", async () => {
    const result = await resolveExchangeRate("USD", "JPY", undefined, {
      fetchImpl: async () => new Response("", { status: 503 }),
    });

    expect(result.snapshot.source).toBe("reference-file");
    expect(result.snapshot.value).toBe("151.03448275862068965517");
    expect(result.notice).toContain("fallback");
  });

  it("rejects unsupported pairs when neither source can resolve them", async () => {
    await expect(resolveExchangeRate("USD", "XXX" as "EUR", undefined, {
      fetchImpl: async () => new Response("not-json", { status: 500 }),
    })).rejects.toThrow("No exchange rate is available");
  });

  it("uses identity without a network request for equal currencies", async () => {
    let calls = 0;
    const result = await resolveExchangeRate("EUR", "EUR", undefined, {
      fetchImpl: async () => {
        calls += 1;
        return new Response("", { status: 500 });
      },
    });

    expect(result.snapshot.value).toBe("1");
    expect(calls).toBe(0);
  });
});
