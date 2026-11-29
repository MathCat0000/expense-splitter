import { describe, expect, it } from "vitest";
import rawSeed from "../../data/sample-groups.json";
import { STORAGE_KEY, loadAppState, persistAppState } from "./storage";

class MemoryStorage implements Storage {
  private values = new Map<string, string>();

  get length(): number {
    return this.values.size;
  }

  clear(): void {
    this.values.clear();
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.values.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

class UnavailableStorage extends MemoryStorage {
  override getItem(): string | null {
    throw new Error("storage unavailable");
  }

  override setItem(): void {
    throw new Error("storage unavailable");
  }
}

describe("local storage boundary", () => {
  it("hydrates and persists the seed when storage is empty", () => {
    const storage = new MemoryStorage();
    const result = loadAppState(storage, rawSeed);

    expect(result.source).toBe("seed");
    expect(result.persistence).toBe("persistent");
    expect(storage.getItem(STORAGE_KEY)).not.toBeNull();
  });

  it("uses a valid stored state without replacing it with the seed", () => {
    const storage = new MemoryStorage();
    const first = loadAppState(storage, rawSeed);
    const stored = JSON.parse(storage.getItem(STORAGE_KEY)!);
    stored.state.groups[0].name = "Local modification";
    storage.setItem(STORAGE_KEY, JSON.stringify(stored));

    const result = loadAppState(storage, rawSeed);

    expect(first.state.groups[0].name).not.toBe("Local modification");
    expect(result.source).toBe("storage");
    expect(result.state.groups[0].name).toBe("Local modification");
  });

  it("adds missing predefined categories to older valid stored states", () => {
    const storage = new MemoryStorage();
    const first = loadAppState(storage, rawSeed);
    const stored = JSON.parse(storage.getItem(STORAGE_KEY)!);
    stored.state.groups[0].categories = [{ id: "category:other", name: "Other", kind: "predefined" }];
    storage.setItem(STORAGE_KEY, JSON.stringify(stored));

    const result = loadAppState(storage, rawSeed);

    expect(result.source).toBe("storage");
    expect(result.state.groups[0].categories.some((category) => category.id === "category:accommodation")).toBe(true);
    expect(first.state.groups[0].categories).toHaveLength(9);
  });

  it("replaces corrupted storage with a validated seed", () => {
    const storage = new MemoryStorage();
    storage.setItem(STORAGE_KEY, "not-json");

    const result = loadAppState(storage, rawSeed);

    expect(result.source).toBe("seed");
    expect(result.persistence).toBe("persistent");
    expect(JSON.parse(storage.getItem(STORAGE_KEY)!).state.groups).toHaveLength(5);
  });

  it("keeps the app usable in memory when storage is unavailable", () => {
    const result = loadAppState(new UnavailableStorage(), rawSeed);

    expect(result.source).toBe("seed");
    expect(result.persistence).toBe("volatile");
    expect(result.notice).toBeDefined();
  });

  it("persists a state through a single versioned envelope", () => {
    const storage = new MemoryStorage();
    const state = loadAppState(storage, rawSeed).state;

    expect(persistAppState(storage, state)).toBe(true);
    expect(JSON.parse(storage.getItem(STORAGE_KEY)!).schemaVersion).toBe(1);
  });
});
