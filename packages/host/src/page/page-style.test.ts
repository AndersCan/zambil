import { describe, expect, test } from "vite-plus/test";
import { pageStyle } from "./page-style.ts";

describe("pageStyle", () => {
  test("the content column wraps a long unbroken name instead of scrolling sideways", () => {
    const content = pageStyle.split("\n").find((rule) => rule.startsWith(".content {"));
    expect(content).toContain("overflow-wrap: anywhere;");
  });

  test("the new-note and rename fields fill the form's width", () => {
    const fields = pageStyle
      .split("\n")
      .find((rule) => rule.startsWith(".new-note input, .rename input {"));
    expect(fields).toBe(
      ".new-note input, .rename input { box-sizing: border-box; display: block; width: 100%; margin-top: 0.25rem; font: inherit; color: var(--text); background: var(--bg); border: 1px solid var(--field); border-radius: 6px; padding: 0.35rem 0.65rem; }",
    );
  });

  test("the hook checkboxes sit inline beside their names, not stretched to the form's width", () => {
    const input = pageStyle
      .split("\n")
      .find((rule) => rule.startsWith(".new-note .hook-choices input {"));
    expect(input).toBe(
      ".new-note .hook-choices input { display: inline; width: auto; margin: 0; padding: 0; }",
    );
  });
});
