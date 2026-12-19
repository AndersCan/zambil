import { expect, test } from "vite-plus/test";
import { diskUse } from "./unit-test-disk-use.ts";

const call = ["req", "uire"].join("");

test("finds a bare fs import after a JSDoc block holding an unclosed backtick", () => {
  const text = ["/**", " * Wrap the value in a `template", " */", 'import fs from "fs";'].join(
    "\n",
  );
  expect(diskUse(text)).toEqual(["fs"]);
});

test("finds a bare fs import after a block comment that spans lines with a backtick in it", () => {
  const text = ["/*", "  a ` lone backtick", "*/", 'import fs from "fs";'].join("\n");
  expect(diskUse(text)).toEqual(["fs"]);
});

test("does not count a require inside a block comment that holds a backtick", () => {
  const text = ["/*", "  a ` lone backtick", `  const fs = ${call}("fs");`, "*/"].join("\n");
  expect(diskUse(text)).toEqual([]);
});
