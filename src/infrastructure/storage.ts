import { calculateBalances } from "../domain/balances";
import { hydrateSeed } from "./hydration";
import type { AppState, Category, CurrencyCode, Group, StorageEnvelope } from "../domain/types";

export const STORAGE_KEY = "expense-splitter:state";

export type PersistenceStatus = "persistent" | "volatile";
export type LoadSource = "storage" | "seed";

export interface LoadAppStateResult {
  state: AppState;
  source: LoadSource;
  persistence: PersistenceStatus;
  notice?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireString(value: unknown, label: string): asserts value is string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${label} must be a non-empty string`);
  }
}

function requireArray(value: unknown, label: string): asserts value is unknown[] {
  if (!Array.isArray(value)) {
    throw new Error(`${label} must be an array`);
  }
}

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

function canonicalCategoryId(name: string): string {
  return `category:${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
}

function ensurePredefinedCategories(state: AppState): AppState {
  return {
    ...state,
    groups: state.groups.map((group) => {
      const existing = new Set(group.categories.map((category) => category.id));
      const missing: Category[] = PREDEFINED_CATEGORIES
        .map((name) => ({ id: canonicalCategoryId(name), name, kind: "predefined" as const }))
        .filter((category) => !existing.has(category.id));

      return missing.length === 0
        ? group
        : { ...group, categories: [...group.categories, ...missing] };
    }),
  };
}

function validateCanonicalState(input: unknown): AppState {
  if (!isRecord(input)) {
    throw new Error("Stored state must be an object");
  }

  requireString(input.localUserId, "state.localUserId");
  requireArray(input.groups, "state.groups");

  if (!isRecord(input.preferences)) {
    throw new Error("state.preferences must be an object");
  }

  if (input.preferences.theme !== "light" && input.preferences.theme !== "dark") {
    throw new Error("state.preferences.theme is invalid");
  }

  for (const [groupIndex, groupValue] of input.groups.entries()) {
    if (!isRecord(groupValue)) {
      throw new Error(`state.groups[${groupIndex}] must be an object`);
    }

    requireString(groupValue.id, `state.groups[${groupIndex}].id`);
    requireString(groupValue.name, `state.groups[${groupIndex}].name`);
    requireString(groupValue.referenceCurrency, `state.groups[${groupIndex}].referenceCurrency`);
    requireString(groupValue.ownerId, `state.groups[${groupIndex}].ownerId`);
    requireArray(groupValue.members, `state.groups[${groupIndex}].members`);
    requireArray(groupValue.categories, `state.groups[${groupIndex}].categories`);
    requireArray(groupValue.expenses, `state.groups[${groupIndex}].expenses`);
    requireArray(groupValue.settlements, `state.groups[${groupIndex}].settlements`);
    requireArray(groupValue.recurringTemplates, `state.groups[${groupIndex}].recurringTemplates`);
    requireArray(groupValue.recurrenceOccurrences, `state.groups[${groupIndex}].recurrenceOccurrences`);
    requireArray(groupValue.activity, `state.groups[${groupIndex}].activity`);

    for (const memberValue of groupValue.members) {
      if (!isRecord(memberValue)) {
        throw new Error("Stored member must be an object");
      }

      requireString(memberValue.id, "member.id");
      requireString(memberValue.name, "member.name");

      if (typeof memberValue.archived !== "boolean") {
        throw new Error("member.archived must be boolean");
      }
    }

    // This validates references, share totals, currencies, rates and the
    // global zero-sum invariant before the state enters the application.
    calculateBalances(groupValue as unknown as Group);
  }

  return ensurePredefinedCategories(input as unknown as AppState);
}

function parseStoredEnvelope(serialized: string): AppState {
  const parsed: unknown = JSON.parse(serialized);

  if (!isRecord(parsed) || parsed.schemaVersion !== 1) {
    throw new Error("Unsupported storage envelope");
  }

  requireString(parsed.savedAt, "storage.savedAt");
  return validateCanonicalState(parsed.state);
}

function createEnvelope(state: AppState): StorageEnvelope {
  return {
    schemaVersion: 1,
    savedAt: new Date().toISOString(),
    state,
  };
}

export function persistAppState(storage: Storage | null | undefined, state: AppState): boolean {
  if (!storage) {
    return false;
  }

  validateCanonicalState(state);

  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(createEnvelope(state)));
    return true;
  } catch {
    return false;
  }
}

function loadSeedFallback(
  storage: Storage | null | undefined,
  seedInput: unknown,
  reason: string,
): LoadAppStateResult {
  const state = hydrateSeed(seedInput);

  if (persistAppState(storage, state)) {
    return {
      state,
      source: "seed",
      persistence: "persistent",
      notice: reason,
    };
  }

  return {
    state,
    source: "seed",
    persistence: "volatile",
    notice: `${reason} Local storage is unavailable; changes will last only for this session.`,
  };
}

export function loadAppState(
  storage: Storage | null | undefined,
  seedInput: unknown,
): LoadAppStateResult {
  if (!storage) {
    return loadSeedFallback(storage, seedInput, "Loaded the demo seed.");
  }

  let serialized: string | null;

  try {
    serialized = storage.getItem(STORAGE_KEY);
  } catch {
    return loadSeedFallback(storage, seedInput, "Local storage is unavailable.");
  }

  if (serialized) {
    try {
      return {
        state: parseStoredEnvelope(serialized),
        source: "storage",
        persistence: "persistent",
      };
    } catch {
      return loadSeedFallback(
        storage,
        seedInput,
        "The local state was invalid and has been replaced with the demo seed.",
      );
    }
  }

  return loadSeedFallback(storage, seedInput, "Loaded the demo seed.");
}
