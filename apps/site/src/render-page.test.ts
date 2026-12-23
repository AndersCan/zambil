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
    expect(steps).toEqual(["s2:session-start", "s4:z", "s5:match"]);
  });
});

describe("renderPage", () => {
  const template = "<ul><!--demo:notes--></ul>";

  test("fills each marker it knows, marks the note the prompt names, and leaves unknown markers", () => {
    expect(renderPage("<p><!--demo:prompt--></p><i><!--demo:unknown--></i>", demo)).toBe(
      "<p>deploy the shop tonight, and write the script the way <mark>z:shell-style</mark> says</p><i><!--demo:unknown--></i>",
    );
  });

  test("the named-context marker gets only the named note, the offer-context marker only the offer", () => {
    const page = renderPage(
      "<a><!--demo:named-context--></a><b><!--demo:offer-context--></b>",
      demo,
    );
    const named = /<a>([^]*?)<\/a>/.exec(page)?.[1] ?? "";
    const offer = /<b>([^]*?)<\/b>/.exec(page)?.[1] ?? "";
    expect({
      namedHasShell: named.includes("name=&quot;shell-style&quot;"),
      namedHasDeploy: named.includes("name=&quot;deploy-shop&quot;"),
      offerHasDeploy: offer.includes("name=&quot;deploy-shop&quot;"),
      offerHasShell: offer.includes("name=&quot;shell-style&quot;"),
    }).toEqual({
      namedHasShell: true,
      namedHasDeploy: false,
      offerHasDeploy: true,
      offerHasShell: false,
    });
  });

  test("lists the notes in the order they reach the agent, the unused one last", () => {
    const page = renderPage(template, demo);
    const order = [...page.matchAll(/data-note="([^"]+)"/g)].map((match) => match[1]);
    expect(order).toEqual(["use-pnpm", "shell-style", "deploy-shop", "code-review"]);
  });
});

describe("highlight", () => {
  test("shows HTML in a note's text as text", () => {
    expect(highlight('<img src=x onerror="alert(1)"> &lt;zambil-note>')).toBe(
      "&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp;lt;zambil-note&gt;",
    );
  });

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

describe("the blocks of zambil output", () => {
  const empty: Demo = {
    notes: [],
    sessionStart: "",
    prompt: "",
    promptContext: "",
    load: { command: "", output: "" },
  };
  function blocksOfPrompt(promptContext: string): string[] {
    return contextBlocks({ ...empty, promptContext }).map((block) => block.text);
  }

  test("a note that holds an embedded note's block, on its own lines, is one block", () => {
    const note =
      '<zambil-note name="a" reason="z">line one\n\n<zambil-note name="b" reason="match">inner</zambil-note></zambil-note>';
    expect(blocksOfPrompt(note)).toEqual([note]);
  });

  test("two sibling notes are two blocks", () => {
    expect(
      blocksOfPrompt(
        '<zambil-note name="a" reason="z">A</zambil-note>\n\n<zambil-note name="b" reason="z">B</zambil-note>',
      ),
    ).toEqual([
      '<zambil-note name="a" reason="z">A</zambil-note>',
      '<zambil-note name="b" reason="z">B</zambil-note>',
    ]);
  });

  test("a sibling after a note that holds an embedded one is a second block", () => {
    const outer =
      '<zambil-note name="a" reason="z">x\n\n<zambil-note name="b" reason="match">inner</zambil-note></zambil-note>';
    const offer = '<zambil-offer name="c" reason="match">C</zambil-offer>';
    expect(blocksOfPrompt(`${outer}\n\n${offer}`)).toEqual([outer, offer]);
  });

  test("a closing tag with no opening one does not join the blocks after it", () => {
    const stray = "x</zambil-note>";
    const note = '<zambil-note name="b" reason="z">B</zambil-note>';
    expect(blocksOfPrompt(`${stray}\n\n${note}`)).toEqual([stray, note]);
  });
});

describe("a small demo", () => {
  const small: Demo = {
    notes: [
      { name: "a", text: "---\ndescription: Note A.\nhooks: [session-start]\n\n---\nBody A." },
      { name: "b", text: "---\ndescription: Note B.\n---\nBody B." },
    ],
    sessionStart: '<zambil-note name="a" reason="session-start">A</zambil-note>',
    prompt: "z:a",
    promptContext:
      '<zambil-note name="a" reason="z">A</zambil-note>\n\n<zambil-offer name="b" reason="match">B</zambil-offer>',
    load: { command: "zambil load b", output: "B" },
  };

  test("a note keeps the route it first came by", () => {
    expect(Object.fromEntries(routes(small))).toEqual({ a: "session-start", b: "match" });
  });

  test("a card shows each property but the description, skips blank lines, and leaves out the props line when there are none", () => {
    expect(renderPage("<!--demo:notes-->", small)).toBe(
      [
        '<article class="note route-session-start" data-note="a"><header><span class="file">a.md</span><span class="why">hook: session-start</span></header><p class="desc">Note A.</p><p class="props"><code class="prop">hooks: [session-start]</code></p><p class="body">Body A.</p></article>',
        '<article class="note route-match" data-note="b"><header><span class="file">b.md</span><span class="why">matched your prompt</span></header><p class="desc">Note B.</p><p class="body">Body B.</p></article>',
      ].join("\n"),
    );
  });

  test("each step's marker gets only that step's blocks", () => {
    expect(
      renderPage(
        "<!--demo:session-start-->|<!--demo:named-context-->|<!--demo:offer-context-->",
        small,
      ),
    ).toBe(
      [
        '<pre class="block s2 route-session-start"><span class="tag">&lt;zambil-note name=&quot;a&quot; reason=&quot;session-start&quot;&gt;</span>A<span class="tag">&lt;/zambil-note&gt;</span></pre>',
        '|<pre class="block s4 route-z"><span class="tag">&lt;zambil-note name=&quot;a&quot; reason=&quot;z&quot;&gt;</span>A<span class="tag">&lt;/zambil-note&gt;</span></pre>',
        '|<pre class="block s5 route-match"><span class="tag">&lt;zambil-offer name=&quot;b&quot; reason=&quot;match&quot;&gt;</span>B<span class="tag">&lt;/zambil-offer&gt;</span></pre>',
      ].join(""),
    );
  });
});
