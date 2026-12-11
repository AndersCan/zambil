import { describe, expect, test } from "vite-plus/test";
import { importsBarePackage } from "./bare-import.ts";

describe("importsBarePackage", () => {
  test.each([
    'import x from "react";',
    "import x from 'react';",
    'export { a } from "react";',
    "export * from 'react';",
    'const m = await import("react");',
    'import("react")',
    'import "react";',
  ])("detects a bare package in %s", (source) => {
    expect(importsBarePackage(source)).toBe(true);
  });

  test.each([
    'import x from "./chunk.js";',
    "import x from '../a.js';",
    'export { a } from "./b.js";',
    'await import("./c.js")',
  ])("keeps relative imports like %s", (source) => {
    expect(importsBarePackage(source)).toBe(false);
  });

  test("finds a named import from a package that spans several lines", () => {
    expect(importsBarePackage('import {\n  useState,\n  useEffect,\n} from "react";\n')).toBe(true);
  });

  test("finds a multi-line re-export from a package", () => {
    expect(importsBarePackage('export {\n a\n} from "pkg"')).toBe(true);
  });

  test("an export clause stops at a line break outside braces, so a line with no from fails fast", () => {
    expect(importsBarePackage('export const a = 1\nconst b = c from "react"')).toBe(false);
  });

  test("keeps a method call named from or import", () => {
    expect(importsBarePackage('const a = Array.from("abc"); loader.import("x");')).toBe(false);
  });

  test("keeps import code inside a string, as an editor's snippets hold", () => {
    expect(importsBarePackage(`X('import {\${names}} from "\${module}"');`)).toBe(false);
    expect(importsBarePackage('const keywords = { "@import": 204, "@media": 216 };')).toBe(false);
  });

  test("keeps a string that only contains the word import", () => {
    expect(importsBarePackage('const s = "import from here";')).toBe(false);
  });
});
