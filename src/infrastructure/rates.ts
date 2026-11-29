import Big from "big.js";
import referenceRates from "../../data/reference-rates.json";
import type {
  CurrencyCode,
  ExchangeRateSnapshot,
} from "../domain/types";

interface FrankfurterResponse {
  date?: string;
  base?: string;
  quote?: string;
  rate?: number;
}

interface ReferenceRatesFile {
  schemaVersion: number;
  capturedAt: string;
  base: CurrencyCode;
  rates: Partial<Record<CurrencyCode, string>>;
}

export interface RateResolution {
  snapshot: ExchangeRateSnapshot;
  notice?: string;
}

export interface RateProviderOptions {
  fetchImpl?: typeof fetch;
  apiBaseUrl?: string;
  now?: () => Date;
}

const reference = referenceRates as ReferenceRatesFile;
const memoryCache = new Map<string, RateResolution>();

function cacheKey(base: CurrencyCode, quote: CurrencyCode, date?: string): string {
  return `${base}:${quote}:${date ?? "latest"}`;
}

function isCurrency(value: string | undefined): value is CurrencyCode {
  return ["USD", "EUR", "GBP", "JPY", "CAD", "AUD", "CHF", "CNY", "INR", "MXN"].includes(value ?? "");
}

function buildSnapshot(
  base: CurrencyCode,
  quote: CurrencyCode,
  value: string,
  capturedAt: string,
  source: ExchangeRateSnapshot["source"],
): ExchangeRateSnapshot {
  return { baseCurrency: base, quoteCurrency: quote, value, capturedAt, source };
}

function referenceRate(base: CurrencyCode, quote: CurrencyCode): string | undefined {
  if (base === quote) {
    return "1";
  }

  const basePerEuro = base === reference.base ? new Big(1) : reference.rates[base] ? new Big(reference.rates[base]) : undefined;
  const quotePerEuro = quote === reference.base ? new Big(1) : reference.rates[quote] ? new Big(reference.rates[quote]) : undefined;

  if (!basePerEuro || !quotePerEuro) {
    return undefined;
  }

  return quotePerEuro.div(basePerEuro).toString();
}

function referenceResolution(
  base: CurrencyCode,
  quote: CurrencyCode,
): RateResolution | undefined {
  const value = referenceRate(base, quote);
  if (!value) {
    return undefined;
  }

  return {
    snapshot: buildSnapshot(
      base,
      quote,
      value,
      reference.capturedAt,
      "reference-file",
    ),
    notice: "Frankfurter is unavailable. Using the local reference rate as a fallback.",
  };
}

async function fetchFrankfurter(
  base: CurrencyCode,
  quote: CurrencyCode,
  date: string | undefined,
  options: RateProviderOptions,
): Promise<RateResolution | undefined> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const apiBaseUrl = options.apiBaseUrl ?? "https://api.frankfurter.dev/v2";
  const endpoint = new URL(`${apiBaseUrl}/rate/${base.toLowerCase()}/${quote.toLowerCase()}`);
  if (date) {
    endpoint.searchParams.set("date", date.slice(0, 10));
  }

  try {
    const response = await fetchImpl(endpoint.toString());
    if (!response.ok) {
      return undefined;
    }
    const payload = (await response.json()) as FrankfurterResponse;
    if (
      !payload.rate ||
      !Number.isFinite(payload.rate) ||
      !isCurrency(payload.base) ||
      !isCurrency(payload.quote)
    ) {
      return undefined;
    }

    return {
      snapshot: buildSnapshot(
        payload.base,
        payload.quote,
        String(payload.rate),
        payload.date ? `${payload.date}T16:00:00.000Z` : (options.now ?? (() => new Date()))().toISOString(),
        "frankfurter",
      ),
    };
  } catch {
    return undefined;
  }
}

export async function resolveExchangeRate(
  base: CurrencyCode,
  quote: CurrencyCode,
  date?: string,
  options: RateProviderOptions = {},
): Promise<RateResolution> {
  const key = cacheKey(base, quote, date);
  const cached = memoryCache.get(key);
  if (cached) {
    return { ...cached, snapshot: { ...cached.snapshot, source: "cache" } };
  }

  if (base === quote) {
    const identity: RateResolution = {
      snapshot: buildSnapshot(
        base,
        quote,
        "1",
        (options.now ?? (() => new Date()))().toISOString(),
        "reference-file",
      ),
    };
    memoryCache.set(key, identity);
    return identity;
  }

  const remote = await fetchFrankfurter(base, quote, date, options);
  const resolved = remote ?? referenceResolution(base, quote);
  if (!resolved) {
    throw new Error(`No exchange rate is available for ${base}/${quote}`);
  }
  memoryCache.set(key, resolved);
  return resolved;
}

export function clearRateCache(): void {
  memoryCache.clear();
}
