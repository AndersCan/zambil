import { describe, expect, test } from "vite-plus/test";
import type { Demo } from "./demo.ts";
import { tidyOutput } from "./demo.ts";
import demoJson from "./demo.json" with { type: "json" };
import { contextBlocks, highlight, renderPage, routes } from "./render-page.ts";

const demo: Demo = demoJson;

describe("the recorded demo", () => {
  test("each note reached the agent the way the page tells it", () => {
    expect(Object.fromEntries(routes(demo))).toEqual({
      "use-pnpm": "session-start",
      "shell-style": "z",
      "deploy-shop": "match",
    });
  });

  test("the agent's context fills at session start, then at the prompt", () => {
    const steps = contextBlocks(demo).map((block) => `${block.step}:${block.route}`);
    expect(steps).toEqual(["s2:session-start", "s4:z", "s4:match"]);
  });
});

describe("renderPage", () => {
  const template = "<ul><!--demo:notes--></ul>";

  test("fills each marker it knows, marks the note the prompt names, and leaves unknown markers", () => {
    expect(renderPage("<p><!--demo:prompt--></p><i><!--demo:unknown--></i>", demo)).toBe(
      "<p>deploy the shop tonight, and write the script the way <mark>z:shell-style</mark> says</p><i><!--demo:unknown--></i>",
    );
  });

  test("lists the notes in the order they reach the agent, the unused one last", () => {
    const page = renderPage(template, demo);
    const order = [...page.matchAll(/data-note="([^"]+)"/g)].map((match) => match[1]);
    expect(order).toEqual(["use-pnpm", "shell-style", "deploy-shop", "code-review"]);
  });
});

describe("highlight", () => {
  test("escapes the output and dims the zambil tags", () => {
    expect(highlight('<zambil-note name="a">x < y</zambil-note>')).toBe(
      '<span class="tag">&lt;zambil-note name=&quot;a&quot;&gt;</span>x &lt; y<span class="tag">&lt;/zambil-note&gt;</span>',
    );
  });
});

describe("tidyOutput", () => {
  test("shows the notes folder in place of the temporary one and drops the timing", () => {
    expect(tidyOutput("load --repo /tmp/x1\n\nTook 88 ms.", { repo: "/tmp/x1" })).toBe(
      "load --repo ~/zambil-notes",
    );
  });
});
