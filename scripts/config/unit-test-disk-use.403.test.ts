import { expect, test } from "vite-plus/test";
import { diskUse } from "./unit-test-disk-use.ts";

test("finds a bare fs import after a line that closes a multi-line template literal", () => {
  const text = [
    "const tpl = `",
    // the closing backtick starts the next line
    '`; import fs from "fs";',
  ].join("\n");
  expect(diskUse(text)).toEqual(["fs"]);
});

test("finds a bare fs require after a line that closes a multi-line template literal", () => {
  const text = [
    "const tpl = `",
    // the closing backtick starts the next line
    '`; const fs = require("fs");',
  ].join("\n");
  expect(diskUse(text)).toEqual(["fs"]);
});

test("finds a bare fs import after a template literal closes mid-line", () => {
  const text = [
    "const s = `",
    // the closing backtick is mid-line
    "  hello`;",
    'import fs from "fs";',
  ].join("\n");
  expect(diskUse(text)).toEqual(["fs"]);
});

test("finds an import after an escaped backtick inside a double-quoted string", () => {
  const text = [
    // a string holding an escaped backtick
    'const x = "\\`";',
    'import fs from "fs";',
  ].join("\n");
  expect(diskUse(text)).toEqual(["fs"]);
});

test("finds an import after a line that starts with a backtick escape in a comment", () => {
  const text = [
    // a comment holding a backtick
    "// use \\`a",
    'import fs from "fs";',
  ].join("\n");
  expect(diskUse(text)).toEqual(["fs"]);
});

test("finds an import after a line holding a backtick in a regex literal", () => {
  const text = [
    // a regex literal holding a backtick
    "/\\`/",
    'import fs from "fs";',
  ].join("\n");
  expect(diskUse(text)).toEqual(["fs"]);
});

test("finds an import after a single-quoted string holding an escaped backtick", () => {
  const text = [
    // a single-quoted string holding an escaped backtick
    "'\\`'",
    'import fs from "fs";',
  ].join("\n");
  expect(diskUse(text)).toEqual(["fs"]);
});

test("finds a dynamic import after an escaped backtick inside a double-quoted string", () => {
  const text = [
    // a string holding an escaped backtick
    'const s = "\\`";',
    'const m = await import("child_process");',
  ].join("\n");
  expect(diskUse(text)).toEqual(["child_process"]);
});
