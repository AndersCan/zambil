import { describe, expect, test } from "vite-plus/test";
import { importsBarePackage } from "./bare-import.ts";

describe("importsBarePackage with from on the next line", () => {
  test.each([
    'import Foo\nfrom "react";',
    'export *\nfrom "react";',
    'import * as ns\nfrom "react";',
    'import { a }\nfrom "react";',
    'import {\n a\n} from "react";',
  ])("detects a bare package in %j", (source) => {
    expect(importsBarePackage(source)).toBe(true);
  });

  test("keeps a relative specifier on the next line", () => {
    expect(importsBarePackage('import Foo\nfrom "./x.js";')).toBe(false);
  });
});
