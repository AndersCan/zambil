import { Window } from "happy-dom";
import { describe, expect, test } from "vite-plus/test";
import { pageShell } from "./page-shell.ts";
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

type UsedHandler = (event: { data: string }) => void;

/** The link's outline style before a use, right after it, and once every timer the page set has run. */
async function outlineThroughUse(prefersReducedMotion: string): Promise<string[]> {
  const window = new Window({ settings: { device: { prefersReducedMotion } } });
  const { document } = window;
  const html = pageShell("Notes", { body: "", sidebar: "", reload: true });
  const style = /<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? "";
  const script = /<script>(let usedToastTimer;[\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
  const element = document.createElement("style");
  element.textContent = style;
  document.head.append(element);
  document.body.innerHTML = '<a id="note" href="/n/a.md">a</a>';
  let used: UsedHandler | undefined;
  function StandInEventSource(): { addEventListener: (...entry: [string, UsedHandler]) => void } {
    return {
      addEventListener: (...entry) => {
        const [type, handler] = entry;
        if (type === "used") used = handler;
      },
    };
  }
  // The page's own script; its timers shortened so the test need not wait the real 4 s.
  new Function(
    "EventSource",
    "navigator",
    "document",
    "setTimeout",
    "clearTimeout",
    "addEventListener",
    "performance",
    script,
  )(
    StandInEventSource,
    {},
    document,
    (callback: () => void) => setTimeout(callback, 5),
    clearTimeout,
    () => {},
    { now: () => 0 },
  );
  const link = document.getElementById("note");
  if (link === null || used === undefined) throw new Error("no link or no used handler");
  const flashed = link;
  function outline(): string {
    return window.getComputedStyle(flashed).getPropertyValue("outline-style");
  }
  const before = outline();
  used({ data: JSON.stringify({ name: "a", href: "/n/a.md", reason: "load" }) });
  const during = outline();
  await new Promise((resolve) => setTimeout(resolve, 50));
  const toastGone = document.getElementById("used-toast")?.classList.contains("shown") === false;
  const after = outline();
  await window.happyDOM.close();
  return [before, during, String(toastGone), after];
}

describe("the used flash under reduced motion", () => {
  test("ends once the use is over, instead of outlining the link until the page reloads", async () => {
    const [before, during, toastGone, after] = await outlineThroughUse("reduce");
    expect({ before, during, toastGone }).toStrictEqual({
      before: "",
      during: "solid",
      toastGone: "true",
    });
    expect(after).not.toBe("solid");
  });
});
