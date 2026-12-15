import { describe, expect, test } from "vite-plus/test";
import { scanLines } from "../render/scan-lines.ts";
import { parseWikilinkTarget } from "../render/parse-wikilink-target.ts";
import { selectValue, valuesNoteProblems } from "./select-value.ts";

describe("valuesNoteProblems: a key under a repeated group name", () => {
  const lines = scanLines("# G\n## a\nx\n# G\n## b\ny\n");

  test("a link to the key finds it, so it is reachable", () => {
    expect(selectValue(lines, parseWikilinkTarget("models#b").subpath)).toEqual({
      kind: "value",
      text: "y",
    });
  });

  test("the key that a link reaches is not reported as unreachable", () => {
    expect(valuesNoteProblems(lines)).toEqual([]);
  });
});
