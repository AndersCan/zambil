import { expect, test } from "vite-plus/test";
import { diskUse } from "./unit-test-disk-use.ts";

test("finds a disk import that shares a line with a leading quoted directive", () => {
  expect(diskUse('"use strict"; import { readFileSync } from "node:fs";')).toEqual(["node:fs"]);
});
