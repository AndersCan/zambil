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

function rule(selector: string): string | undefined {
  return pageStyle.split("\n").find((line) => line.startsWith(`${selector} {`));
}

describe("pageStyle hook choices", () => {
  test("the hook fieldset is boxed with a border, padding and bottom margin", () => {
    expect(rule(".new-note .hook-choices")).toBe(
      ".new-note .hook-choices { margin: 0 0 0.75rem; padding: 0.5rem 0.75rem; border: 1px solid var(--line); border-radius: var(--radius); }",
    );
  });

  test("each hook label is an inline flex row with a gap and right margin", () => {
    expect(rule(".new-note .hook-choices label")).toBe(
      ".new-note .hook-choices label { display: inline-flex; gap: 0.4rem; align-items: center; margin: 0 1.25rem 0 0; }",
    );
  });
});
