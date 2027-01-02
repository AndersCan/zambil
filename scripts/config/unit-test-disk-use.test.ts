import { expect, test } from "vite-plus/test";
import { diskUse, isUnitTestPath } from "./unit-test-disk-use.ts";

const call = ["req", "uire"].join("");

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

test("finds an import that follows a closed block comment on the same line", () => {
  expect(diskUse('/* a */ import fs from "fs";')).toEqual(["fs"]);
  expect(diskUse('/* a */\nimport fs from "fs";')).toEqual(["fs"]);
});

test("a regex literal holding a backtick does not hide a later import", () => {
  expect(diskUse('const re = /[/`]/;\nimport fs from "fs";')).toEqual(["fs"]);
});

test("a slash inside a regex class does not end the regex early", () => {
  expect(diskUse('function f(s) {\n  return /[/`]/.test(s);\n}\nimport fs from "fs";\n')).toEqual([
    "fs",
  ]);
  expect(diskUse('const r = /[/`]/;\nimport fs from "fs";\n')).toEqual(["fs"]);
});

test("an import after the closing backtick of a template on the same line is found", () => {
  expect(diskUse('const tpl = `\n`; const t = 1; import fs from "fs";')).toEqual(["fs"]);
  expect(diskUse('const tpl = `\n`; import fs from "fs";')).toEqual(["fs"]);
});

test("a regex after throw does not hide a later import", () => {
  expect(diskUse('function f(s) {\n  throw /`/;\n}\nimport fs from "fs";')).toEqual(["fs"]);
});

test("a regex after instanceof does not hide a later import", () => {
  expect(diskUse('s instanceof /`/;\nimport fs from "fs";')).toEqual(["fs"]);
});

test("a regex after the ) of an if header does not hide a later import", () => {
  expect(diskUse('if (s.length) /`/.test(s);\nimport fs from "fs";')).toEqual(["fs"]);
});

test("finds an import equals require of a disk module", () => {
  expect(diskUse('import fs = require("fs");')).toEqual(["fs"]);
});

test("finds a require call that is not the first thing on its line", () => {
  expect(diskUse(`const x = 1; const fs = ${call}("node:fs");`)).toEqual(["node:fs"]);
});

test("finds a dynamic import written with a no-substitution template", () => {
  expect(diskUse("const fs = await import(`node:fs`);")).toEqual(["node:fs"]);
});

test("counts an import that names a type inside braces, as the scanner did", () => {
  expect(diskUse('import { type Stats } from "node:fs";')).toEqual(["node:fs"]);
});

test("does not count an import, export or require that is inside a string, template or comment", () => {
  expect(diskUse('const s = "import fs from \\"fs\\";";')).toEqual([]);
  expect(diskUse(["const t = `", 'import fs from "fs";', "`;"].join("\n"))).toEqual([]);
  expect(diskUse('// import fs from "fs";')).toEqual([]);
  expect(diskUse(["/*", 'import fs from "fs";', "*/"].join("\n"))).toEqual([]);
  expect(diskUse(`const s = "${call}('fs')";`)).toEqual([]);
});

test("does not count export type from a disk module, or a type-only import equals", () => {
  expect(diskUse('export type { Stats } from "node:fs";')).toEqual([]);
  expect(diskUse('import type fs = require("fs");')).toEqual([]);
});

test("a string literal passed to a call that is not require or import does not count", () => {
  expect(diskUse('foo("node:fs");')).toEqual([]);
});

test("finds a require call made as a property access", () => {
  expect(diskUse(`const fs = module.${call}("fs");`)).toEqual(["fs"]);
});

test("a property access that is not named require does not count", () => {
  expect(diskUse('const fs = a.required("fs");')).toEqual([]);
});

test("require and import of a non-literal do not count", () => {
  expect(diskUse(`const f = ${call}(name);`)).toEqual([]);
  expect(diskUse("const f = await import(name);")).toEqual([]);
});

test("finds a require call through a parenthesized callee", () => {
  expect(diskUse('const fs = (require)("fs");')).toEqual(["fs"]);
});

test("finds a require call through a comma expression callee", () => {
  expect(diskUse('const fs = (0, require)("fs");')).toEqual(["fs"]);
});

test("finds a require call made through an element access", () => {
  expect(diskUse('const fs = module["require"]("fs");')).toEqual(["fs"]);
  expect(diskUse("const fs = module[`require`]('os');")).toEqual(["os"]);
});

test("finds a require call through .call with a this argument", () => {
  expect(diskUse(`const fs = require.call(null, "fs");`)).toEqual(["fs"]);
  expect(diskUse('const fs = module["require"].call(null, "os");')).toEqual(["os"]);
});

test("finds a require call through an optional property access", () => {
  expect(diskUse('const fs = module?.require("fs");')).toEqual(["fs"]);
});

test("does not count a .call whose object is not require, or a .call without a disk module", () => {
  expect(diskUse('const fs = x.call(y, "fs");')).toEqual([]);
  expect(diskUse('const fs = require.call(null, "vite-plus/test");')).toEqual([]);
});

test("does not count a require call on a non-literal through a parenthesized callee", () => {
  expect(diskUse("const fs = (require)(name);")).toEqual([]);
});
