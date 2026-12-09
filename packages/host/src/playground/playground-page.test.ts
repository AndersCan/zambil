import { describe, expect, test } from "vite-plus/test";
import { playgroundPage, type PlaygroundView } from "./playground-page.ts";
import { maxPromptLength } from "./playground-query.ts";
import type { PlaygroundTurn } from "../server/host-types.ts";

const INTRO_TEXT =
  "This page replays a pretend session through the same hooks as a real one, and shows what each hook adds to the agent context. It writes nothing, and it runs again when a note changes.";
const INTRO_HTML = `<p class="playground-intro">${INTRO_TEXT}</p>`;

function view(overrides: Partial<PlaygroundView> = {}): PlaygroundView {
  return {
    state: { steps: [], folder: undefined },
    turns: [],
    noteHrefs: new Map(),
    draft: "",
    notice: undefined,
    ...overrides,
  };
}

function promptTurn(prompt: string, overrides: Partial<PlaygroundTurn> = {}): PlaygroundTurn {
  return {
    step: { kind: "prompt", prompt },
    context: "",
    notes: [],
    matches: [],
    problem: undefined,
    ...overrides,
  };
}

/** Every paragraph as its class and its text, in page order. */
function paragraphs(body: string): string[][] {
  return Array.from(body.matchAll(/<p class="([^"]*)">([^<]*)<\/p>/g), (match) => [
    match[1] ?? "",
    match[2] ?? "",
  ]);
}

describe("playgroundPage", () => {
  test("an empty view has the intro, the form and the empty paragraph", () => {
    const body = playgroundPage(view());
    expect(body).toEqual(
      [
        INTRO_HTML,
        '<form class="playground" method="get" action="/playground">',
        '<label for="playground-prompt">Prompt</label>',
        '<textarea id="playground-prompt" name="prompt" maxlength="2000"></textarea>',
        '<label for="playground-cwd">Working folder</label>',
        '<input id="playground-cwd" name="cwd" value="">',
        '<div class="buttons">',
        '<button type="submit" name="do" value="prompt">Send prompt</button>',
        '<button type="submit" name="do" value="start">Start session</button>',
        '<button type="submit" name="do" value="subagent">Start subagent</button>',
        '<button type="submit" name="do" value="compact">Compact</button>',
        "</div>",
        "</form>",
        '<p class="playground-empty">No steps yet. Start a session or send a prompt.</p>',
      ].join("\n"),
    );
  });

  test("a folder and a draft are escaped in the form fields", () => {
    const body = playgroundPage(view({ state: { steps: [], folder: "a'b" }, draft: "<x>" }));
    expect({
      cwd: body.match(/<input id="playground-cwd" name="cwd" value="([^"]*)">/)?.[1],
      prompt: body.match(
        /<textarea id="playground-prompt" name="prompt" maxlength="2000">([^<]*)<\/textarea>/,
      )?.[1],
    }).toEqual({ cwd: "a&#39;b", prompt: "&lt;x&gt;" });
  });

  test("a note name with an apostrophe is escaped in the notes list", () => {
    const body = playgroundPage(
      view({
        turns: [
          promptTurn("p", {
            context: "c",
            notes: [{ name: "O'Brien", form: "offer" }],
          }),
        ],
      }),
    );
    expect(body.match(/<ul class="playground-notes">\n([\s\S]*?)\n<\/ul>/)?.[1]).toEqual(
      '<li>O&#39;Brien <span class="form">offer</span></li>',
    );
  });

  test("a prompt turn with an empty prompt has an empty blockquote", () => {
    const body = playgroundPage(view({ turns: [promptTurn("")] }));
    expect(body.match(/<blockquote class="playground-prompt">([^<]*)<\/blockquote>/)?.[1]).toEqual(
      "",
    );
  });

  test("a context with a line break counts both sides of it", () => {
    const body = playgroundPage(view({ turns: [promptTurn("p", { context: "a\nb" })] }));
    expect(body.match(/<p class="playground-size">([^<]*)<\/p>/)?.[1]).toEqual("3 characters");
  });

  test("a session of many steps gives one hidden input per step", () => {
    const steps = Array.from({ length: 50 }, () => ({ kind: "compact" as const }));
    const body = playgroundPage(view({ state: { steps, folder: undefined } }));
    expect(
      Array.from(body.matchAll(/<input type="hidden" name="([^"]*)"/g), (match) => match[1]),
    ).toEqual(Array.from({ length: 50 }, () => "step"));
  });

  test("a turn with a problem and no context still lists the nothing paragraph", () => {
    const body = playgroundPage(view({ turns: [promptTurn("p", { problem: "Stale." })] }));
    expect(paragraphs(body)).toEqual([
      ["playground-intro", INTRO_TEXT],
      ["playground-problem", "Stale."],
      ["playground-nothing", "Nothing is added to the context."],
    ]);
  });
});

describe("playgroundPage: prompt limit", () => {
  test("the prompt box stops the browser at maxPromptLength characters", () => {
    const body = playgroundPage(view());
    expect(body.match(/<textarea id="playground-prompt"[^>]*>/)?.[0]).toEqual(
      `<textarea id="playground-prompt" name="prompt" maxlength="${maxPromptLength}">`,
    );
  });
});

describe("playgroundPage: note names", () => {
  test("a listed note with a page is a link and one without a page is plain text", () => {
    const body = playgroundPage(
      view({
        noteHrefs: new Map([["soup-stock", "/path/soup-stock.md"]]),
        turns: [
          promptTurn("p", {
            context: "c",
            notes: [
              { name: "soup-stock", form: "content" },
              { name: "ghost", form: "offer" },
            ],
          }),
        ],
      }),
    );
    expect(body.match(/<ul class="playground-notes">\n([\s\S]*?)\n<\/ul>/)?.[1]).toEqual(
      [
        '<li><a href="/path/soup-stock.md">soup-stock</a> <span class="form">content</span></li>',
        '<li>ghost <span class="form">offer</span></li>',
      ].join("\n"),
    );
  });
});
