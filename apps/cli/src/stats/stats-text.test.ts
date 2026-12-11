import { describe, expect, it } from "vite-plus/test";
import type { NoteSize } from "@zambil/core/note-size";
import { statsText } from "./stats-text.ts";
import type { UsageReason } from "@zambil/core/usage-entry";
import type { UsageRow } from "@zambil/core/summarize-usage";

type Note = UsageRow["note"];
type Usage = NonNullable<UsageRow["usage"]>;

const now = new Date("2026-06-01T12:00:00Z");

function note(name: string): Note {
  return {
    kind: "note",
    name,
    path: `notes/${name}.md`,
    description: "A plain note.",
    aliases: [],
    tags: [],
    hooks: [],
    projects: [],
    paths: [],
    triggers: [],
    expiry: { kind: "never" },
    whenExpired: "stop",
    properties: {},
  };
}

interface SizeOptions {
  tokens: number;
}

function size(words: number, options: SizeOptions): NoteSize {
  return { words, tokens: options.tokens };
}

interface UsageOptions {
  offers: number;
  lastUsedAt?: string;
}

function usage(uses: number, options: UsageOptions): Usage {
  const byReason: Record<UsageReason, number> = { load: 0, named: 0, hook: 0, offer: 0 };
  const { offers, lastUsedAt } = options;
  return lastUsedAt === undefined
    ? { byReason, uses, offers }
    : { byReason, uses, offers, lastUsedAt };
}

describe("statsText", () => {
  it("ends the table with exactly one newline and no blank line", () => {
    const rows: UsageRow[] = [
      { note: note("solo"), usage: undefined, size: size(1, { tokens: 1 }) },
    ];
    const text = statsText(rows, { now });
    expect(text.endsWith("\n")).toBe(true);
    expect(text.endsWith("\n\n")).toBe(false);
  });

  it("prints No notes. for an empty list of rows and no header", () => {
    const rows: UsageRow[] = [];
    expect(statsText(rows, { now })).toBe("No notes.\n");
  });

  it("shows the uses and offers of a row that has usage, not the usage of another row", () => {
    const rows: UsageRow[] = [
      { note: note("a"), usage: usage(7, { offers: 9 }), size: size(1, { tokens: 1 }) },
      { note: note("b"), usage: usage(2, { offers: 0 }), size: size(1, { tokens: 1 }) },
    ];
    expect(statsText(rows, { now })).toBe(
      [
        "NAME  USES  OFFERS  LAST USED  WORDS  TOKENS",
        "a     7     9       never      1      ~1",
        "b     2     0       never      1      ~1",
        "",
      ].join("\n"),
    );
  });

  it("ages lastUsedAt in days for a use two days before now", () => {
    const rows: UsageRow[] = [
      {
        note: note("old"),
        usage: usage(1, { offers: 0, lastUsedAt: "2026-05-30T12:00:00Z" }),
        size: size(1, { tokens: 1 }),
      },
    ];
    expect(statsText(rows, { now })).toBe(
      [
        "NAME  USES  OFFERS  LAST USED  WORDS  TOKENS",
        "old   1     0       2 d ago    1      ~1",
        "",
      ].join("\n"),
    );
  });

  it("prints zero tokens as ~0 and zero words as 0", () => {
    const rows: UsageRow[] = [
      { note: note("empty"), usage: undefined, size: size(0, { tokens: 0 }) },
    ];
    expect(statsText(rows, { now })).toBe(
      [
        "NAME   USES  OFFERS  LAST USED  WORDS  TOKENS",
        "empty  0     0       never      0      ~0",
        "",
      ].join("\n"),
    );
  });

  it("aligns the columns to the widest cell of each column", () => {
    const rows: UsageRow[] = [
      { note: note("x"), usage: undefined, size: size(1, { tokens: 1 }) },
      { note: note("a-much-longer-name"), usage: undefined, size: size(1000, { tokens: 1 }) },
    ];
    expect(statsText(rows, { now })).toBe(
      [
        "NAME                USES  OFFERS  LAST USED  WORDS  TOKENS",
        "x                   0     0       never      1      ~1",
        "a-much-longer-name  0     0       never      1000   ~1",
        "",
      ].join("\n"),
    );
  });
});
