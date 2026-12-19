import { expect, test } from "vite-plus/test";
import { diskUse, isUnitTestPath } from "./unit-test-disk-use.ts";

test("finds a value import from node:fs on one line", () => {
  expect(diskUse('import { readFileSync } from "node:fs";')).toEqual(["node:fs"]);
});

test("finds a value import split over several lines", () => {
  const text = ["import {", "  readFileSync,", "  writeFileSync,", '} from "node:fs";'].join("\n");
  expect(diskUse(text)).toEqual(["node:fs"]);
});

test("finds node:fs/promises, node:os and node:child_process", () => {
  const text = [
    'import { mkdir } from "node:fs/promises";',
    'import { homedir } from "node:os";',
    'import { spawn } from "node:child_process";',
  ].join("\n");
  expect(diskUse(text)).toEqual(["node:fs/promises", "node:os", "node:child_process"]);
});

test("does not count import type from a disk module", () => {
  expect(diskUse('import type { Stats } from "node:fs";')).toEqual([]);
});

test("does not count an import line embedded in a string", () => {
  const text = ["const lines = [", "  'import { spawn } from \"node:child_process\";',", "];"].join(
    "\n",
  );
  expect(diskUse(text)).toEqual([]);
});

test("finds an import of the write-test-repo helper", () => {
  expect(diskUse('import { writeTestRepo } from "@zambil/core/write-test-repo";')).toEqual([
    "@zambil/core/write-test-repo",
  ]);
  expect(diskUse('import { writeTestRepo } from "./write-test-repo.ts";')).toEqual([
    "./write-test-repo.ts",
  ]);
});

test("ignores an import from a module that does not touch the disk", () => {
  expect(diskUse('import { test } from "vite-plus/test";')).toEqual([]);
});

test("finds bare specifiers fs, fs/promises, os and child_process", () => {
  const text = [
    'import { readFileSync } from "fs";',
    'import { mkdir } from "fs/promises";',
    'import { homedir } from "os";',
    'import { spawn } from "child_process";',
  ].join("\n");
  expect(diskUse(text)).toEqual(["fs", "fs/promises", "os", "child_process"]);
});

test("finds a require of a disk module", () => {
  const text = [
    "const base = 1;",
    '  const fs = require("node:fs");',
    "const os = require('os');",
  ].join("\n");
  expect(diskUse(text)).toEqual(["node:fs", "os"]);
});

test("finds a dynamic import of a disk module", () => {
  const text = [
    "const base = 1;",
    '  const fs = await import("node:fs");',
    "const { spawn } = await import('child_process');",
  ].join("\n");
  expect(diskUse(text)).toEqual(["node:fs", "child_process"]);
});

test("finds a static import that starts a line, indented or not", () => {
  const text = ['import "node:fs";', '  import { readFileSync } from "node:fs";'].join("\n");
  expect(diskUse(text)).toEqual(["node:fs", "node:fs"]);
});

test("does not count a dynamic import line that is inside a string", () => {
  const text = ["const lines = [", "  '  const fs = await import(\"node:fs\");',", "];"].join("\n");
  expect(diskUse(text)).toEqual([]);
});

test("finds a re-export from a disk module", () => {
  const text = ['export { readFileSync } from "node:fs";', 'export * from "fs/promises";'].join(
    "\n",
  );
  expect(diskUse(text)).toEqual(["node:fs", "fs/promises"]);
});

test("does not count export type from a disk module", () => {
  expect(diskUse('export type { Stats } from "node:fs";')).toEqual([]);
});

test("accepts a unit test path and rejects e2e paths and other files", () => {
  expect(isUnitTestPath("packages/core/src/note/note.test.ts")).toBe(true);
  expect(isUnitTestPath("scripts/config/unit-test-disk-use.test.ts")).toBe(true);
  expect(isUnitTestPath("scripts/opencode-e2e/zambil-notes.e2e.test.ts")).toBe(false);
  expect(isUnitTestPath("apps/cli/e2e/install.test.ts")).toBe(false);
  expect(isUnitTestPath("packages/core/src/note/note.ts")).toBe(false);
});

test("a regex after return does not hide a later import", () => {
  const text = [
    "export function hasTick(s) {",
    "  return /`/.test(s);",
    "}",
    'import fs from "fs";',
  ].join("\n");
  expect(diskUse(text)).toEqual(["fs"]);
});
