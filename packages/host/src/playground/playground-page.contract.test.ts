import { describe, expect, test } from "vite-plus/test";
import { playgroundPage, type PlaygroundView } from "./playground-page.ts";
import type { PlaygroundStep, PlaygroundTurn } from "../server/host-types.ts";
import type { PlaygroundState } from "./playground-query.ts";

const noSteps: PlaygroundState = { steps: [], folder: undefined };
const oneStep: PlaygroundStep[] = [{ kind: "session-start" }];

const startButton = '<button type="submit" name="do" value="start">Start session</button>';
const promptButton = '<button type="submit" name="do" value="prompt">Send prompt</button>';
const subagentButton = '<button type="submit" name="do" value="subagent">Start subagent</button>';
const compactButton = '<button type="submit" name="do" value="compact">Compact</button>';
const undoButton = '<button type="submit" name="do" value="undo">Undo last step</button>';
const resetButton = '<button type="submit" name="do" value="reset">Reset</button>';
const startingButtons = [promptButton, startButton, subagentButton, compactButton];

const hiddenInput = /<input type="hidden"[^>]*>/g;
const button = /<button type="submit" name="do" value="[^"]*">[^<]*<\/button>/g;
const listItem = /<li>[\s\S]*?<\/li>/g;

function view(overrides: Partial<PlaygroundView> = {}): PlaygroundView {
  return {
    state: noSteps,
    turns: [],
    noteHrefs: new Map(),
    draft: "",
    notice: undefined,
    ...overrides,
  };
}

function turn(step: PlaygroundStep, overrides: Partial<PlaygroundTurn> = {}): PlaygroundTurn {
  return { step, context: "", notes: [], matches: [], problem: undefined, ...overrides };
}

/** Every exact match of a regular expression, in order. */
function all(html: string, pattern: RegExp): string[] {
  return html.match(pattern) ?? [];
}

interface OccurrencesOptions {
  fragment: string;
}

interface InOrderOptions {
  fragments: string[];
}

/** The fragments that occur in the html, each as many times as it occurs, in the order of the list. */
function occurrences(html: string, options: OccurrencesOptions): string[] {
  const pieces = html.split(options.fragment);
  const afterFirst = pieces.slice(1);
  return afterFirst.map(() => options.fragment);
}

/** The fragments, ordered by where each first occurs in the html; a fragment that is missing sorts first. */
function inOrder(html: string, options: InOrderOptions): string[] {
  const placed: Array<{ fragment: string; at: number }> = [];
  for (const fragment of options.fragments) placed.push({ fragment, at: html.indexOf(fragment) });
  placed.sort((left, right) => left.at - right.at);
  const names: string[] = [];
  for (const entry of placed) names.push(entry.fragment);
  return names;
}

const introStart = '<p class="playground-intro">';
const noticeNothing = '<p class="playground-notice">Nothing to undo.</p>';

describe("playgroundPage", () => {
  describe("intro and notice", () => {
    test("the body starts with the intro paragraph", () => {
      const body = playgroundPage(view());
      expect(body).toMatch(/^<p class="playground-intro">[\s\S]*?<\/p>/);
    });

    test("a set notice is a playground-notice paragraph after the intro", () => {
      const body = playgroundPage(view({ notice: "Nothing to undo." }));
      expect(inOrder(body, { fragments: [introStart, noticeNothing] })).toEqual([
        introStart,
        noticeNothing,
      ]);
    });

    test("an undefined notice gives no playground-notice paragraph", () => {
      const body = playgroundPage(view({ notice: undefined }));
      expect(all(body, /playground-notice/g)).toEqual([]);
    });
  });

  describe("the form", () => {
    const formTag = '<form class="playground" method="get" action="/playground">';

    test("one form, with the exact opening tag", () => {
      const body = playgroundPage(view());
      expect(all(body, /<form\b/g)).toEqual(["<form"]);
      expect(occurrences(body, { fragment: formTag })).toEqual([formTag]);
    });

    test("one hidden input per step, in order, with stepValue values", () => {
      const steps: PlaygroundStep[] = [
        { kind: "session-start" },
        { kind: "compact" },
        { kind: "subagent-start" },
        { kind: "prompt", prompt: "x" },
      ];
      const body = playgroundPage(view({ state: { steps, folder: undefined } }));
      expect(all(body, hiddenInput)).toEqual([
        '<input type="hidden" name="step" value="start">',
        '<input type="hidden" name="step" value="compact">',
        '<input type="hidden" name="step" value="subagent">',
        '<input type="hidden" name="step" value="prompt:x">',
      ]);
    });

    test("no steps gives no hidden step input", () => {
      const body = playgroundPage(view());
      expect(all(body, hiddenInput)).toEqual([]);
    });

    test("an empty prompt step has the value prompt: alone", () => {
      const body = playgroundPage(
        view({ state: { steps: [{ kind: "prompt", prompt: "" }], folder: undefined } }),
      );
      expect(all(body, hiddenInput)).toEqual(['<input type="hidden" name="step" value="prompt:">']);
    });

    test("a prompt step keeps its colons and line breaks after the first colon", () => {
      const body = playgroundPage(
        view({ state: { steps: [{ kind: "prompt", prompt: "a: b\nc" }], folder: undefined } }),
      );
      expect(all(body, hiddenInput)).toEqual([
        '<input type="hidden" name="step" value="prompt:a: b\nc">',
      ]);
    });

    test("the prompt label is for playground-prompt", () => {
      const body = playgroundPage(view());
      const label = '<label for="playground-prompt">Prompt</label>';
      expect(occurrences(body, { fragment: label })).toEqual([label]);
    });

    test("the textarea is named prompt and holds the draft", () => {
      const body = playgroundPage(view({ draft: "hello world" }));
      const textarea =
        '<textarea id="playground-prompt" name="prompt" maxlength="2000">hello world</textarea>';
      expect(occurrences(body, { fragment: textarea })).toEqual([textarea]);
    });

    test("an empty draft gives an empty textarea", () => {
      const body = playgroundPage(view({ draft: "" }));
      const textarea =
        '<textarea id="playground-prompt" name="prompt" maxlength="2000"></textarea>';
      expect(occurrences(body, { fragment: textarea })).toEqual([textarea]);
    });

    test("the working folder label is for playground-cwd", () => {
      const body = playgroundPage(view());
      const label = '<label for="playground-cwd">Working folder</label>';
      expect(occurrences(body, { fragment: label })).toEqual([label]);
    });

    test("the cwd input holds the folder", () => {
      const body = playgroundPage(view({ state: { steps: [], folder: "/work/repos/x" } }));
      const input = '<input id="playground-cwd" name="cwd" value="/work/repos/x">';
      expect(occurrences(body, { fragment: input })).toEqual([input]);
    });

    test("an undefined folder gives an empty cwd value", () => {
      const body = playgroundPage(view({ state: { steps: [], folder: undefined } }));
      const input = '<input id="playground-cwd" name="cwd" value="">';
      expect(occurrences(body, { fragment: input })).toEqual([input]);
    });

    test("with no steps, the buttons are the four starting buttons in a buttons div", () => {
      const body = playgroundPage(view());
      expect(occurrences(body, { fragment: '<div class="buttons">' })).toEqual([
        '<div class="buttons">',
      ]);
      expect(all(body, button)).toEqual(startingButtons);
    });

    test("with a step, Undo last step and Reset follow Compact", () => {
      const body = playgroundPage(view({ state: { steps: oneStep, folder: undefined } }));
      expect(all(body, button)).toEqual([...startingButtons, undoButton, resetButton]);
    });
  });

  describe("the turns", () => {
    test("no turn gives the empty paragraph and no turn list", () => {
      const body = playgroundPage(view());
      const empty =
        '<p class="playground-empty">No steps yet. Start a session or send a prompt.</p>';
      expect(occurrences(body, { fragment: empty })).toEqual([empty]);
      expect(occurrences(body, { fragment: '<ol class="playground-turns">' })).toEqual([]);
    });

    test("turns give a turn list with one item per turn and no empty paragraph", () => {
      const body = playgroundPage(
        view({ turns: [turn({ kind: "session-start" }), turn({ kind: "compact" })] }),
      );
      expect(occurrences(body, { fragment: '<ol class="playground-turns">' })).toEqual([
        '<ol class="playground-turns">',
      ]);
      expect(all(body, /<li class="playground-turn">/g)).toEqual([
        '<li class="playground-turn">',
        '<li class="playground-turn">',
      ]);
      expect(all(body, /playground-empty/g)).toEqual([]);
    });

    test("each turn heading names its step", () => {
      const body = playgroundPage(
        view({
          turns: [
            turn({ kind: "session-start" }),
            turn({ kind: "compact" }),
            turn({ kind: "subagent-start" }),
            turn({ kind: "prompt", prompt: "p" }),
          ],
        }),
      );
      expect(all(body, /<h2>[^<]*<\/h2>/g)).toEqual([
        "<h2>Session start</h2>",
        "<h2>Compact</h2>",
        "<h2>Subagent start</h2>",
        "<h2>Prompt</h2>",
      ]);
    });

    test("only a prompt turn has a blockquote, holding its prompt", () => {
      const body = playgroundPage(
        view({
          turns: [
            turn({ kind: "session-start" }),
            turn({ kind: "prompt", prompt: "a" }),
            turn({ kind: "compact" }),
            turn({ kind: "prompt", prompt: "b" }),
          ],
        }),
      );
      expect(all(body, /<blockquote class="playground-prompt">[^<]*<\/blockquote>/g)).toEqual([
        '<blockquote class="playground-prompt">a</blockquote>',
        '<blockquote class="playground-prompt">b</blockquote>',
      ]);
    });

    test("a set problem is a playground-problem paragraph", () => {
      const body = playgroundPage(
        view({ turns: [turn({ kind: "compact" }, { problem: "No match." })] }),
      );
      expect(all(body, /<p class="playground-problem">[^<]*<\/p>/g)).toEqual([
        '<p class="playground-problem">No match.</p>',
      ]);
    });

    test("an undefined problem gives no playground-problem paragraph", () => {
      const body = playgroundPage(view({ turns: [turn({ kind: "compact" })] }));
      expect(all(body, /playground-problem/g)).toEqual([]);
    });

    test("matches give a Similar notes heading and a matches list", () => {
      const body = playgroundPage(
        view({
          turns: [turn({ kind: "prompt", prompt: "p" }, { matches: [{ name: "m", score: 0.5 }] })],
        }),
      );
      expect(occurrences(body, { fragment: "<h3>Similar notes</h3>" })).toEqual([
        "<h3>Similar notes</h3>",
      ]);
      expect(all(body, /<ul class="playground-matches">/g)).toEqual([
        '<ul class="playground-matches">',
      ]);
    });

    test("no matches give no Similar notes heading and no matches list", () => {
      const body = playgroundPage(view({ turns: [turn({ kind: "prompt", prompt: "p" })] }));
      expect(all(body, /Similar notes|playground-matches/g)).toEqual([]);
    });

    test("a match without a href is plain text: the name, a space and the score", () => {
      const body = playgroundPage(
        view({
          turns: [turn({ kind: "prompt", prompt: "p" }, { matches: [{ name: "b", score: 0.1 }] })],
        }),
      );
      expect(all(body, listItem)).toEqual(['<li>b <span class="score">0.10</span></li>']);
    });

    test("a match with a href is a link, in order with the score", () => {
      const body = playgroundPage(
        view({
          turns: [
            turn(
              { kind: "prompt", prompt: "p" },
              {
                matches: [
                  { name: "a", score: 0.9 },
                  { name: "b", score: 0.5 },
                ],
              },
            ),
          ],
          noteHrefs: new Map([["a", "/path/a.md"]]),
        }),
      );
      expect(all(body, listItem)).toEqual([
        '<li><a href="/path/a.md">a</a> <span class="score">0.90</span></li>',
        '<li>b <span class="score">0.50</span></li>',
      ]);
    });

    test("scores show two decimals by toFixed(2): the boundaries and a rounding case", () => {
      const body = playgroundPage(
        view({
          turns: [
            turn(
              { kind: "prompt", prompt: "p" },
              {
                matches: [
                  { name: "x", score: 1 },
                  { name: "y", score: 0 },
                  { name: "z", score: 0.126 },
                ],
              },
            ),
          ],
        }),
      );
      expect(all(body, /<span class="score">[^<]*<\/span>/g)).toEqual([
        '<span class="score">1.00</span>',
        '<span class="score">0.00</span>',
        '<span class="score">0.13</span>',
      ]);
    });

    test("an empty context says nothing is added, with no context heading, size or pre", () => {
      const body = playgroundPage(view({ turns: [turn({ kind: "compact" })] }));
      const nothing = '<p class="playground-nothing">Nothing is added to the context.</p>';
      expect(occurrences(body, { fragment: nothing })).toEqual([nothing]);
      expect(all(body, /Added to the context|playground-size|playground-context/g)).toEqual([]);
    });

    test("a context gives the Added heading and a notes list with content or offer", () => {
      const body = playgroundPage(
        view({
          turns: [
            turn(
              { kind: "session-start" },
              {
                context: "abc",
                notes: [
                  { name: "a", form: "content" },
                  { name: "b", form: "offer" },
                ],
              },
            ),
          ],
        }),
      );
      expect(occurrences(body, { fragment: "<h3>Added to the context</h3>" })).toEqual([
        "<h3>Added to the context</h3>",
      ]);
      const notes = all(body, /<ul class="playground-notes">[\s\S]*?<\/ul>/g);
      expect(notes.map((list) => all(list, listItem))).toEqual([
        [
          '<li>a <span class="form">content</span></li>',
          '<li>b <span class="form">offer</span></li>',
        ],
      ]);
    });

    test("a linked note name is a link in the notes list", () => {
      const body = playgroundPage(
        view({
          turns: [
            turn(
              { kind: "session-start" },
              { context: "abc", notes: [{ name: "a", form: "content" }] },
            ),
          ],
          noteHrefs: new Map([["a", "/path/a.md"]]),
        }),
      );
      expect(all(body, listItem)).toEqual([
        '<li><a href="/path/a.md">a</a> <span class="form">content</span></li>',
      ]);
    });

    test("no notes give no notes list, but the heading, size and pre remain", () => {
      const body = playgroundPage(
        view({ turns: [turn({ kind: "session-start" }, { context: "abc" })] }),
      );
      expect(all(body, /<ul class="playground-notes">/g)).toEqual([]);
      expect(
        all(
          body,
          /<h3>Added to the context<\/h3>|<p class="playground-size">[^<]*<\/p>|<pre class="playground-context">[^<]*<\/pre>/g,
        ),
      ).toEqual([
        "<h3>Added to the context</h3>",
        '<p class="playground-size">3 characters</p>',
        '<pre class="playground-context">abc</pre>',
      ]);
    });

    test("a context of one code unit says 1 character", () => {
      const body = playgroundPage(
        view({ turns: [turn({ kind: "session-start" }, { context: "x" })] }),
      );
      expect(all(body, /<p class="playground-size">[^<]*<\/p>/g)).toEqual([
        '<p class="playground-size">1 character</p>',
      ]);
    });

    test("the size counts UTF-16 code units: one emoji is 2 characters", () => {
      const body = playgroundPage(
        view({ turns: [turn({ kind: "session-start" }, { context: "\u{1F600}" })] }),
      );
      expect(all(body, /<p class="playground-size">[^<]*<\/p>/g)).toEqual([
        '<p class="playground-size">2 characters</p>',
      ]);
    });

    test("the context is shown in a pre with its text, line breaks kept", () => {
      const body = playgroundPage(
        view({ turns: [turn({ kind: "session-start" }, { context: "a\nb" })] }),
      );
      expect(all(body, /<pre class="playground-context">[\s\S]*?<\/pre>/g)).toEqual([
        '<pre class="playground-context">a\nb</pre>',
      ]);
    });

    test("within a turn the parts come in the listed order", () => {
      const body = playgroundPage(
        view({
          turns: [
            turn(
              { kind: "prompt", prompt: "hi" },
              {
                problem: "P",
                matches: [{ name: "m", score: 0.5 }],
                context: "ctx",
                notes: [{ name: "n", form: "content" }],
              },
            ),
          ],
        }),
      );
      expect(
        inOrder(body, {
          fragments: [
            "<h2>Prompt</h2>",
            '<blockquote class="playground-prompt">hi</blockquote>',
            '<p class="playground-problem">P</p>',
            "<h3>Similar notes</h3>",
            "<h3>Added to the context</h3>",
            '<ul class="playground-notes">',
            '<p class="playground-size">3 characters</p>',
            '<pre class="playground-context">ctx</pre>',
          ],
        }),
      ).toEqual([
        "<h2>Prompt</h2>",
        '<blockquote class="playground-prompt">hi</blockquote>',
        '<p class="playground-problem">P</p>',
        "<h3>Similar notes</h3>",
        "<h3>Added to the context</h3>",
        '<ul class="playground-notes">',
        '<p class="playground-size">3 characters</p>',
        '<pre class="playground-context">ctx</pre>',
      ]);
    });
  });

  test('a value with <, & and " is escaped everywhere it appears', () => {
    const marker = 'a<b&"c';
    const escaped = "a&lt;b&amp;&quot;c";
    const body = playgroundPage({
      state: { steps: [{ kind: "prompt", prompt: marker }], folder: marker },
      turns: [
        turn(
          { kind: "prompt", prompt: marker },
          {
            context: marker,
            notes: [{ name: marker, form: "content" }],
            matches: [{ name: marker, score: 0.5 }],
            problem: marker,
          },
        ),
      ],
      noteHrefs: new Map([[marker, `/p/${marker}`]]),
      draft: marker,
      notice: marker,
    });
    expect(occurrences(body, { fragment: marker })).toEqual([]);
    expect(occurrences(body, { fragment: `<p class="playground-notice">${escaped}</p>` })).toEqual([
      `<p class="playground-notice">${escaped}</p>`,
    ]);
    expect(
      occurrences(body, {
        fragment: `<textarea id="playground-prompt" name="prompt" maxlength="2000">${escaped}</textarea>`,
      }),
    ).toEqual([
      `<textarea id="playground-prompt" name="prompt" maxlength="2000">${escaped}</textarea>`,
    ]);
    expect(
      occurrences(body, { fragment: `<input id="playground-cwd" name="cwd" value="${escaped}">` }),
    ).toEqual([`<input id="playground-cwd" name="cwd" value="${escaped}">`]);
    expect(occurrences(body, { fragment: `value="prompt:${escaped}"` })).toEqual([
      `value="prompt:${escaped}"`,
    ]);
    expect(
      occurrences(body, {
        fragment: `<blockquote class="playground-prompt">${escaped}</blockquote>`,
      }),
    ).toEqual([`<blockquote class="playground-prompt">${escaped}</blockquote>`]);
    expect(occurrences(body, { fragment: `<p class="playground-problem">${escaped}</p>` })).toEqual(
      [`<p class="playground-problem">${escaped}</p>`],
    );
    expect(
      occurrences(body, {
        fragment: `<a href="/p/${escaped}">${escaped}</a> <span class="score">0.50</span>`,
      }),
    ).toEqual([`<a href="/p/${escaped}">${escaped}</a> <span class="score">0.50</span>`]);
    expect(
      occurrences(body, {
        fragment: `<a href="/p/${escaped}">${escaped}</a> <span class="form">content</span>`,
      }),
    ).toEqual([`<a href="/p/${escaped}">${escaped}</a> <span class="form">content</span>`]);
    expect(
      occurrences(body, { fragment: `<pre class="playground-context">${escaped}</pre>` }),
    ).toEqual([`<pre class="playground-context">${escaped}</pre>`]);
  });
});
