import { expect, test } from "vite-plus/test";
import type { Note } from "@zambil/core/note";
import type { NoteUsage, UsageRow } from "@zambil/core/summarize-usage";
import { statsPage } from "./stats-page.ts";

const HEAD =
  '<table class="stats"><thead><tr><th>Note</th><th>Uses</th><th>Offers</th><th>Last used</th><th>Words</th><th>Tokens</th></tr></thead><tbody>';
const END = "</tbody></table>";

interface PlainNoteOptions {
  path: string;
}

function plainNote(name: string, options: PlainNoteOptions): Note {
  return {
    kind: "note",
    name,
    path: options.path,
    aliases: [],
    tags: [],
    hooks: [],
    projects: [],
    paths: [],
    triggers: [],
    expiry: { kind: "never" },
    properties: {},
  };
}

interface UsageOfOptions {
  offers: number;
  lastUsedAt?: string;
}

function usageOf(uses: number, options: UsageOfOptions): NoteUsage {
  const usage: NoteUsage = {
    uses,
    offers: options.offers,
    byReason: { load: uses, named: 0, hook: 0, offer: options.offers },
  };
  if (options.lastUsedAt !== undefined) usage.lastUsedAt = options.lastUsedAt;
  return usage;
}

function notePath(note: Note): string {
  return `/notes/${note.path}`;
}

function noon(): Date {
  return new Date("2026-12-11T12:00:00Z");
}

test("writes a lone row with the summary and the table, using the note name as link text", () => {
  const rows: UsageRow[] = [
    {
      note: plainNote("alpha", { path: "alpha.md" }),
      usage: undefined,
      size: { words: 3, tokens: 2 },
    },
  ];
  expect(statsPage(rows, { now: noon(), hrefOf: notePath })).toBe(
    `<p class="stats-summary">1 note, 0 used, 0 offered.</p>\n${HEAD}<tr><td><a href="/notes/alpha.md">alpha</a></td><td>0</td><td>0</td><td>never</td><td>3</td><td>~2</td></tr>${END}`,
  );
});

test("passes each row's note to hrefOf and links to the value it returns", () => {
  const seen: string[] = [];
  const rows: UsageRow[] = [
    {
      note: plainNote("alpha", { path: "a/alpha.md" }),
      usage: undefined,
      size: { words: 1, tokens: 1 },
    },
    {
      note: plainNote("beta", { path: "b/beta.md" }),
      usage: undefined,
      size: { words: 1, tokens: 1 },
    },
  ];
  const html = statsPage(rows, {
    now: noon(),
    hrefOf: (note) => {
      seen.push(note.name);
      return `/n/${note.path}`;
    },
  });
  expect(seen).toEqual(["alpha", "beta"]);
  expect(html).toBe(
    `<p class="stats-summary">2 notes, 0 used, 0 offered.</p>\n${HEAD}<tr><td><a href="/n/a/alpha.md">alpha</a></td><td>0</td><td>0</td><td>never</td><td>1</td><td>~1</td></tr><tr><td><a href="/n/b/beta.md">beta</a></td><td>0</td><td>0</td><td>never</td><td>1</td><td>~1</td></tr>${END}`,
  );
});

test("counts zero used and zero offered when every row has zero uses and offers", () => {
  const rows: UsageRow[] = [
    {
      note: plainNote("alpha", { path: "alpha.md" }),
      usage: usageOf(0, { offers: 0 }),
      size: { words: 3, tokens: 2 },
    },
    {
      note: plainNote("beta", { path: "beta.md" }),
      usage: usageOf(0, { offers: 0 }),
      size: { words: 5, tokens: 4 },
    },
  ];
  expect(statsPage(rows, { now: noon(), hrefOf: notePath })).toBe(
    `<p class="stats-summary">2 notes, 0 used, 0 offered.</p>\n${HEAD}<tr><td><a href="/notes/alpha.md">alpha</a></td><td>0</td><td>0</td><td>never</td><td>3</td><td>~2</td></tr><tr><td><a href="/notes/beta.md">beta</a></td><td>0</td><td>0</td><td>never</td><td>5</td><td>~4</td></tr>${END}`,
  );
});

test("counts a row as both used and offered when it has both", () => {
  const rows: UsageRow[] = [
    {
      note: plainNote("alpha", { path: "alpha.md" }),
      usage: usageOf(1, { offers: 1, lastUsedAt: "2026-12-11T11:30:00Z" }),
      size: { words: 3, tokens: 2 },
    },
  ];
  expect(statsPage(rows, { now: noon(), hrefOf: notePath })).toBe(
    `<p class="stats-summary">1 note, 1 used, 1 offered.</p>\n${HEAD}<tr><td><a href="/notes/alpha.md">alpha</a></td><td>1</td><td>1</td><td>30 min ago</td><td>3</td><td>~2</td></tr>${END}`,
  );
});

test("shows the age of lastUsedAt even when the uses count is zero", () => {
  const rows: UsageRow[] = [
    {
      note: plainNote("alpha", { path: "alpha.md" }),
      usage: usageOf(0, { offers: 0, lastUsedAt: "2026-12-11T11:30:00Z" }),
      size: { words: 3, tokens: 2 },
    },
  ];
  expect(statsPage(rows, { now: noon(), hrefOf: notePath })).toBe(
    `<p class="stats-summary">1 note, 0 used, 0 offered.</p>\n${HEAD}<tr><td><a href="/notes/alpha.md">alpha</a></td><td>0</td><td>0</td><td>30 min ago</td><td>3</td><td>~2</td></tr>${END}`,
  );
});

test("shows a UTC date for a lastUsedAt older than 30 days", () => {
  const rows: UsageRow[] = [
    {
      note: plainNote("alpha", { path: "alpha.md" }),
      usage: usageOf(4, { offers: 0, lastUsedAt: "2026-10-01T08:00:00Z" }),
      size: { words: 3, tokens: 2 },
    },
  ];
  expect(statsPage(rows, { now: noon(), hrefOf: notePath })).toBe(
    `<p class="stats-summary">1 note, 1 used, 0 offered.</p>\n${HEAD}<tr><td><a href="/notes/alpha.md">alpha</a></td><td>4</td><td>0</td><td>2026-10-01</td><td>3</td><td>~2</td></tr>${END}`,
  );
});

test("writes zero words and a tilde before a zero token count", () => {
  const rows: UsageRow[] = [
    {
      note: plainNote("alpha", { path: "alpha.md" }),
      usage: undefined,
      size: { words: 0, tokens: 0 },
    },
  ];
  expect(statsPage(rows, { now: noon(), hrefOf: notePath })).toBe(
    `<p class="stats-summary">1 note, 0 used, 0 offered.</p>\n${HEAD}<tr><td><a href="/notes/alpha.md">alpha</a></td><td>0</td><td>0</td><td>never</td><td>0</td><td>~0</td></tr>${END}`,
  );
});

test("writes large counts without a thousands separator", () => {
  const rows: UsageRow[] = [
    {
      note: plainNote("alpha", { path: "alpha.md" }),
      usage: usageOf(1234, { offers: 0, lastUsedAt: "2026-12-11T11:30:00Z" }),
      size: { words: 1234567, tokens: 987654 },
    },
  ];
  expect(statsPage(rows, { now: noon(), hrefOf: notePath })).toBe(
    `<p class="stats-summary">1 note, 1 used, 0 offered.</p>\n${HEAD}<tr><td><a href="/notes/alpha.md">alpha</a></td><td>1234</td><td>0</td><td>30 min ago</td><td>1234567</td><td>~987654</td></tr>${END}`,
  );
});

test("escapes a single quote in the note name as &#39;", () => {
  const rows: UsageRow[] = [
    {
      note: plainNote("it's", { path: "its.md" }),
      usage: undefined,
      size: { words: 1, tokens: 1 },
    },
  ];
  expect(statsPage(rows, { now: noon(), hrefOf: notePath })).toBe(
    `<p class="stats-summary">1 note, 0 used, 0 offered.</p>\n${HEAD}<tr><td><a href="/notes/its.md">it&#39;s</a></td><td>0</td><td>0</td><td>never</td><td>1</td><td>~1</td></tr>${END}`,
  );
});

test("escapes the href returned by hrefOf, including angle brackets and single quotes", () => {
  const rows: UsageRow[] = [
    {
      note: plainNote("plain", { path: "x.md" }),
      usage: undefined,
      size: { words: 1, tokens: 1 },
    },
  ];
  expect(statsPage(rows, { now: noon(), hrefOf: () => "/a<b>'c" })).toBe(
    `<p class="stats-summary">1 note, 0 used, 0 offered.</p>\n${HEAD}<tr><td><a href="/a&lt;b&gt;&#39;c">plain</a></td><td>0</td><td>0</td><td>never</td><td>1</td><td>~1</td></tr>${END}`,
  );
});

test("renders a row whose name is empty without changing the layout", () => {
  const rows: UsageRow[] = [
    {
      note: plainNote("", { path: "empty.md" }),
      usage: undefined,
      size: { words: 0, tokens: 0 },
    },
  ];
  expect(statsPage(rows, { now: noon(), hrefOf: notePath })).toBe(
    `<p class="stats-summary">1 note, 0 used, 0 offered.</p>\n${HEAD}<tr><td><a href="/notes/empty.md"></a></td><td>0</td><td>0</td><td>never</td><td>0</td><td>~0</td></tr>${END}`,
  );
});
