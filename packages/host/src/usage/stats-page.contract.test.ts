import { expect, test } from "vite-plus/test";
import type { NoteUsage, UsageRow } from "@zambil/core/summarize-usage";
import type { Note } from "@zambil/core/note";
import { statsPage } from "./stats-page.ts";

interface UsageOptions {
  uses: number;
  offers: number;
  lastUsedAt?: string;
  lastOfferedAt?: string;
}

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

function usageOf(options: UsageOptions): NoteUsage {
  const usage: NoteUsage = {
    uses: options.uses,
    offers: options.offers,
    byReason: { load: options.uses, named: 0, hook: 0, offer: options.offers },
  };
  if (options.lastUsedAt !== undefined) usage.lastUsedAt = options.lastUsedAt;
  if (options.lastOfferedAt !== undefined) usage.lastOfferedAt = options.lastOfferedAt;
  return usage;
}

function notePath(note: Note): string {
  return `/notes/${note.path}`;
}

function noon(): Date {
  return new Date("2026-12-11T12:00:00Z");
}

test("returns the no-notes paragraph for an empty list of rows", () => {
  expect(statsPage([], { now: noon(), hrefOf: notePath })).toBe("<p>No notes.</p>");
});

test("writes the summary as 1 note for a single row", () => {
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

test("writes the summary as notes for two or more rows", () => {
  const rows: UsageRow[] = [
    {
      note: plainNote("alpha", { path: "alpha.md" }),
      usage: undefined,
      size: { words: 3, tokens: 2 },
    },
    {
      note: plainNote("beta", { path: "beta.md" }),
      usage: undefined,
      size: { words: 5, tokens: 4 },
    },
  ];
  expect(statsPage(rows, { now: noon(), hrefOf: notePath })).toBe(
    `<p class="stats-summary">2 notes, 0 used, 0 offered.</p>\n${HEAD}<tr><td><a href="/notes/alpha.md">alpha</a></td><td>0</td><td>0</td><td>never</td><td>3</td><td>~2</td></tr><tr><td><a href="/notes/beta.md">beta</a></td><td>0</td><td>0</td><td>never</td><td>5</td><td>~4</td></tr>${END}`,
  );
});

test("counts used as the rows whose uses are above zero, not the sum of uses", () => {
  const rows: UsageRow[] = [
    {
      note: plainNote("alpha", { path: "alpha.md" }),
      usage: usageOf({ uses: 2, offers: 0, lastUsedAt: "2026-12-11T11:30:00Z" }),
      size: { words: 3, tokens: 2 },
    },
    {
      note: plainNote("beta", { path: "beta.md" }),
      usage: usageOf({ uses: 0, offers: 0 }),
      size: { words: 5, tokens: 4 },
    },
  ];
  expect(statsPage(rows, { now: noon(), hrefOf: notePath })).toBe(
    `<p class="stats-summary">2 notes, 1 used, 0 offered.</p>\n${HEAD}<tr><td><a href="/notes/alpha.md">alpha</a></td><td>2</td><td>0</td><td>30 min ago</td><td>3</td><td>~2</td></tr><tr><td><a href="/notes/beta.md">beta</a></td><td>0</td><td>0</td><td>never</td><td>5</td><td>~4</td></tr>${END}`,
  );
});

test("counts offered as the rows whose offers are above zero, not the sum of offers", () => {
  const rows: UsageRow[] = [
    {
      note: plainNote("alpha", { path: "alpha.md" }),
      usage: usageOf({ uses: 0, offers: 2 }),
      size: { words: 3, tokens: 2 },
    },
    {
      note: plainNote("beta", { path: "beta.md" }),
      usage: usageOf({ uses: 1, offers: 0, lastUsedAt: "2026-12-11T11:30:00Z" }),
      size: { words: 5, tokens: 4 },
    },
  ];
  expect(statsPage(rows, { now: noon(), hrefOf: notePath })).toBe(
    `<p class="stats-summary">2 notes, 1 used, 1 offered.</p>\n${HEAD}<tr><td><a href="/notes/alpha.md">alpha</a></td><td>0</td><td>2</td><td>never</td><td>3</td><td>~2</td></tr><tr><td><a href="/notes/beta.md">beta</a></td><td>1</td><td>0</td><td>30 min ago</td><td>5</td><td>~4</td></tr>${END}`,
  );
});

test("puts a newline between the summary paragraph and the table", () => {
  const rows: UsageRow[] = [
    {
      note: plainNote("gamma", { path: "gamma.md" }),
      usage: undefined,
      size: { words: 1, tokens: 1 },
    },
  ];
  expect(statsPage(rows, { now: noon(), hrefOf: notePath })).toBe(
    `<p class="stats-summary">1 note, 0 used, 0 offered.</p>\n${HEAD}<tr><td><a href="/notes/gamma.md">gamma</a></td><td>0</td><td>0</td><td>never</td><td>1</td><td>~1</td></tr>${END}`,
  );
});

test("writes the table header cells Note, Uses, Offers, Last used, Words, Tokens with no whitespace between tags", () => {
  const rows: UsageRow[] = [
    {
      note: plainNote("alpha", { path: "alpha.md" }),
      usage: undefined,
      size: { words: 3, tokens: 2 },
    },
  ];
  expect(statsPage(rows, { now: noon(), hrefOf: notePath })).toBe(
    '<p class="stats-summary">1 note, 0 used, 0 offered.</p>\n<table class="stats"><thead><tr><th>Note</th><th>Uses</th><th>Offers</th><th>Last used</th><th>Words</th><th>Tokens</th></tr></thead><tbody><tr><td><a href="/notes/alpha.md">alpha</a></td><td>0</td><td>0</td><td>never</td><td>3</td><td>~2</td></tr></tbody></table>',
  );
});

test("writes a row as the link cell, then uses, offers, last used, words and the tokens cell with a tilde", () => {
  const rows: UsageRow[] = [
    {
      note: plainNote("alpha", { path: "alpha.md" }),
      usage: usageOf({ uses: 1, offers: 2, lastUsedAt: "2026-12-11T11:30:00Z" }),
      size: { words: 12, tokens: 7 },
    },
  ];
  expect(statsPage(rows, { now: noon(), hrefOf: notePath })).toBe(
    `<p class="stats-summary">1 note, 1 used, 1 offered.</p>\n${HEAD}<tr><td><a href="/notes/alpha.md">alpha</a></td><td>1</td><td>2</td><td>30 min ago</td><td>12</td><td>~7</td></tr>${END}`,
  );
});

test("writes the last used cell as the age of lastUsedAt measured from now", () => {
  const rows: UsageRow[] = [
    {
      note: plainNote("beta", { path: "beta.md" }),
      usage: usageOf({ uses: 1, offers: 0, lastUsedAt: "2026-12-11T09:00:00Z" }),
      size: { words: 5, tokens: 4 },
    },
  ];
  expect(statsPage(rows, { now: noon(), hrefOf: notePath })).toBe(
    `<p class="stats-summary">1 note, 1 used, 0 offered.</p>\n${HEAD}<tr><td><a href="/notes/beta.md">beta</a></td><td>1</td><td>0</td><td>3 h ago</td><td>5</td><td>~4</td></tr>${END}`,
  );
});

test("writes never in the last used cell when the usage has no lastUsedAt, even with a lastOfferedAt", () => {
  const rows: UsageRow[] = [
    {
      note: plainNote("alpha", { path: "alpha.md" }),
      usage: usageOf({ uses: 0, offers: 2, lastOfferedAt: "2026-12-11T11:30:00Z" }),
      size: { words: 3, tokens: 2 },
    },
  ];
  expect(statsPage(rows, { now: noon(), hrefOf: notePath })).toBe(
    `<p class="stats-summary">1 note, 0 used, 1 offered.</p>\n${HEAD}<tr><td><a href="/notes/alpha.md">alpha</a></td><td>0</td><td>2</td><td>never</td><td>3</td><td>~2</td></tr>${END}`,
  );
});

test("writes 0, 0 and never for a row without usage", () => {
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

test("keeps the rows in the order given", () => {
  const rows: UsageRow[] = [
    {
      note: plainNote("beta", { path: "beta.md" }),
      usage: usageOf({ uses: 1, offers: 0, lastUsedAt: "2026-12-11T11:30:00Z" }),
      size: { words: 5, tokens: 4 },
    },
    {
      note: plainNote("alpha", { path: "alpha.md" }),
      usage: usageOf({ uses: 1, offers: 0, lastUsedAt: "2026-12-11T11:30:00Z" }),
      size: { words: 3, tokens: 2 },
    },
  ];
  expect(statsPage(rows, { now: noon(), hrefOf: notePath })).toBe(
    `<p class="stats-summary">2 notes, 2 used, 0 offered.</p>\n${HEAD}<tr><td><a href="/notes/beta.md">beta</a></td><td>1</td><td>0</td><td>30 min ago</td><td>5</td><td>~4</td></tr><tr><td><a href="/notes/alpha.md">alpha</a></td><td>1</td><td>0</td><td>30 min ago</td><td>3</td><td>~2</td></tr>${END}`,
  );
});

test('escapes the note name with escapeHtml, so < & and " are not read as markup', () => {
  const rows: UsageRow[] = [
    {
      note: plainNote('Tips <b & "x', { path: "tips.md" }),
      usage: undefined,
      size: { words: 1, tokens: 1 },
    },
  ];
  expect(statsPage(rows, { now: noon(), hrefOf: notePath })).toBe(
    `<p class="stats-summary">1 note, 0 used, 0 offered.</p>\n${HEAD}<tr><td><a href="/notes/tips.md">Tips &lt;b &amp; &quot;x</a></td><td>0</td><td>0</td><td>never</td><td>1</td><td>~1</td></tr>${END}`,
  );
});

test("escapes the href from hrefOf with escapeHtml inside the double-quoted attribute", () => {
  const rows: UsageRow[] = [
    {
      note: plainNote("plain", { path: 'a&b"c.md' }),
      usage: undefined,
      size: { words: 1, tokens: 1 },
    },
  ];
  expect(statsPage(rows, { now: noon(), hrefOf: notePath })).toBe(
    `<p class="stats-summary">1 note, 0 used, 0 offered.</p>\n${HEAD}<tr><td><a href="/notes/a&amp;b&quot;c.md">plain</a></td><td>0</td><td>0</td><td>never</td><td>1</td><td>~1</td></tr>${END}`,
  );
});
