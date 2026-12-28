import { describe, expect, test } from "vite-plus/test";
import { parseLinkTarget } from "./parse-link-target.ts";

describe("parseLinkTarget", () => {
  test("drops a .md that has a trailing space before a # part", () => {
    expect(parseLinkTarget("ops/Deploy.md ")).toBe("Deploy");
  });

  test("drops a .md that has a trailing space and no folder", () => {
    expect(parseLinkTarget("Deploy.md ")).toBe("Deploy");
  });
});
