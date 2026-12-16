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

test("does not scan text inside a template literal that opens on a line holding an import", () => {
  const text = ["const src = [", '`import fs from "fs";', "more`,", "];"].join("\n");
  expect(diskUse(text)).toEqual([]);
});

test("finds an import after a template literal whose text holds an apostrophe", () => {
  const text = ["const s = `it's`;", 'import fs from "fs";'].join("\n");
  expect(diskUse(text)).toEqual(["fs"]);
});

test("finds an import after a template literal that opens and closes on a line led by a backtick", () => {
  const text = ['`x`; import fs from "fs";'].join("\n");
  expect(diskUse(text)).toEqual(["fs"]);
});

test("finds an import after a template literal holding an escaped backtick", () => {
  const text = ["const s = `a\\`b`;", 'import fs from "fs";'].join("\n");
  expect(diskUse(text)).toEqual(["fs"]);
});

test("finds an import after a line led by an unclosed double quote", () => {
  const text = ['"abc', 'import fs from "fs";'].join("\n");
  expect(diskUse(text)).toEqual(["fs"]);
});

test("finds an import after a line comment holding a backtick", () => {
  const text = ["// `", 'import fs from "fs";'].join("\n");
  expect(diskUse(text)).toEqual(["fs"]);
});

test("finds an import after a regex literal holding a backtick", () => {
  const text = ["/`/", 'import fs from "fs";'].join("\n");
  expect(diskUse(text)).toEqual(["fs"]);
});
