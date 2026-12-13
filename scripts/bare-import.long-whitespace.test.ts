import { describe, expect, test } from "vite-plus/test";
import { importsBarePackage } from "./bare-import.ts";

describe("importsBarePackage on a long run of whitespace", () => {
  test("finishes quickly when a run of spaces follows export with no from", () => {
    const source = "export" + " ".repeat(128000) + "x";
    const start = performance.now();
    expect(importsBarePackage(source)).toBe(false);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  test("still finds a from after a long run of spaces", () => {
    expect(importsBarePackage("export" + " ".repeat(20000) + 'from "react";')).toBe(true);
  });
});
