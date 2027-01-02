import { describe, expect, test } from "vite-plus/test";
import { parseFrontmatter } from "./parse-frontmatter.ts";

describe("parseFrontmatter", () => {
  test("keeps dates as text and reads lists", () => {
    const parsed = parseFrontmatter("expires: 2026-11-28\ntags:\n  - ops\nenabled: yes\n");
    expect(parsed).toEqual({
      ok: true,
      value: { expires: "2026-11-28", tags: ["ops"], enabled: "yes" },
    });
  });

  test("keeps a number's written text when it would print differently", () => {
    const parsed = parseFrontmatter(
      [
        "a: 1.10",
        "b: 1.0",
        "c: 12345678901234567890",
        "d: 0x1F",
        "e: 007",
        "f: 1e3",
        "g: .nan",
        "h:",
        "  - 1.10",
      ].join("\n"),
    );
    expect(parsed).toEqual({
      ok: true,
      value: {
        a: "1.10",
        b: "1.0",
        c: "12345678901234567890",
        d: "0x1F",
        e: "007",
        f: "1e3",
        g: ".nan",
        h: ["1.10"],
      },
    });
  });

  test("keeps the written text of a number used as a key", () => {
    expect(parseFrontmatter("1.10: x\n")).toEqual({ ok: true, value: { "1.10": "x" } });
  });

  test("still reads plain numbers as numbers", () => {
    expect(parseFrontmatter("a: 3\nb: -2\nc: 1.5\nd: !!int 007\n")).toEqual({
      ok: true,
      value: { a: 3, b: -2, c: 1.5, d: 7 },
    });
  });

  test("reads an empty block as no properties", () => {
    expect([parseFrontmatter(""), parseFrontmatter("# only a comment\n")]).toEqual([
      { ok: true, value: {} },
      { ok: true, value: {} },
    ]);
  });

  test("reports YAML that does not parse or is not a mapping", () => {
    const broken = parseFrontmatter("tags: [a\n");
    const notMapping = parseFrontmatter("- a\n- b\n");
    expect({
      broken: broken.ok === false && broken.error.startsWith("the frontmatter is not valid YAML: "),
      notMapping,
    }).toEqual({
      broken: true,
      notMapping: { ok: false, error: "the frontmatter is not a list of properties" },
    });
  });
});
