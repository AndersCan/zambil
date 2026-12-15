import { expect, test } from "vite-plus/test";
import { diskUse } from "./unit-test-disk-use.ts";

const call = ["req", "uire"].join("");

test("finds a disk import that shares a line with a leading quoted directive", () => {
  expect(diskUse('"use strict"; import { readFileSync } from "node:fs";')).toEqual(["node:fs"]);
});

test("finds a require that shares a line with a leading quoted literal", () => {
  expect(diskUse(`'x'; const fs = ${call}('fs');`)).toEqual(["fs"]);
});

test("does not count a call inside a string that opens on the line and is not closed there", () => {
  expect(diskUse(`'\`start of a template ${call}("fs")'`)).toEqual([]);
});
