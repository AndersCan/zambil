import { describe, expect, test } from "vite-plus/test";
import { pageStyle } from "./page-style.ts";

describe("pageStyle", () => {
  test("the content column wraps a long unbroken name instead of scrolling sideways", () => {
    const content = pageStyle.split("\n").find((rule) => rule.startsWith(".content {"));
    expect(content).toContain("overflow-wrap: anywhere;");
  });
});
