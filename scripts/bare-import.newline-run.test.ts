import { describe, expect, test } from "vite-plus/test";
import { importsBarePackage } from "./bare-import.ts";

describe("importsBarePackage on a long run of newlines", () => {
  test("finishes quickly when a run of newlines precedes a non-import", () => {
    const source = "\n".repeat(128000) + "x";
    const start = performance.now();
    expect(importsBarePackage(source)).toBe(false);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  test("still finds an import after a long run of newlines", () => {
    expect(importsBarePackage("\n".repeat(20000) + 'import "react";')).toBe(true);
  });
});
