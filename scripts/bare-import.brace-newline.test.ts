import { describe, expect, test } from "vite-plus/test";
import { importsBarePackage } from "./bare-import.ts";

describe("importsBarePackage with a default and a brace clause on separate lines", () => {
  test("detects a bare package when the brace group starts a new line", () => {
    expect(importsBarePackage('import x,\n{ a } from "react";')).toBe(true);
  });

  test("keeps a relative specifier in the same shape", () => {
    expect(importsBarePackage('import x,\n{ a } from "./x.js";')).toBe(false);
  });
});
