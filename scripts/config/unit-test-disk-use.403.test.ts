import { expect, test } from "vite-plus/test";
import { diskUse } from "./unit-test-disk-use.ts";

test("finds a bare fs import after a line that closes a multi-line template literal", () => {
  const text = ["const tpl = `", '`; import fs from "fs";'].join("\n");
  expect(diskUse(text)).toEqual(["fs"]);
});

test("finds a bare fs require after a line that closes a multi-line template literal", () => {
  const text = ["const tpl = `", '`; const fs = require("fs");'].join("\n");
  expect(diskUse(text)).toEqual(["fs"]);
});
