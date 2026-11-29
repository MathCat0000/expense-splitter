import { describe, expect, it } from "vitest";

describe("test toolchain", () => {
  it("executes TypeScript tests in the Node environment", () => {
    expect(import.meta.env.MODE).toBe("test");
  });
});
