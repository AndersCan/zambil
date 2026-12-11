import { describe, expect, it } from "vite-plus/test";
import type { NoteSize } from "@zambil/core/note-size";
import { statsText } from "./stats-text.ts";
import type { UsageReason } from "@zambil/core/usage-entry";
import type { UsageRow } from "@zambil/core/summarize-usage";

type Note = UsageRow["note"];
type Usage = NonNullable<UsageRow["usage"]>;

interface UsageFields {
  uses: number;
  offers: number;
  lastUsedAt?: string;
  lastOfferedAt?: string;
}

interface SizeFields {
  words: number;
  tokens: number;
}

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

function size(fields: SizeFields): NoteSize {
  return { words: fields.words, tokens: fields.tokens };
}

function usage(fields: UsageFields): Usage {
  const byReason: Record<UsageReason, number> = { load: 0, named: 0, hook: 0, offer: 0 };
  return { byReason, ...fields };
}

describe("statsText", () => {
  it("prints No notes. followed by a newline when there are no rows", () => {
    expect(statsText([], { now })).toBe("No notes.\n");
  });

  it("prints the header NAME, USES, OFFERS, LAST USED, WORDS and TOKENS, then one line per row and a newline", () => {
    const rows: UsageRow[] = [
      {
        note: note("setup"),
        usage: usage({ uses: 3, offers: 5, lastUsedAt: "2026-06-01T11:59:30Z" }),
        size: size({ words: 120, tokens: 310 }),
      },
      {
        note: note("deploy-check"),
        usage: usage({ uses: 0, offers: 2, lastOfferedAt: "2026-05-20T12:00:00Z" }),
        size: size({ words: 45, tokens: 99 }),
      },
    ];
    expect(statsText(rows, { now })).toBe(
      [
        "NAME          USES  OFFERS  LAST USED  WORDS  TOKENS",
        "setup         3     5       just now   120    ~310",
        "deploy-check  0     2       never      45     ~99",
        "",
      ].join("\n"),
    );
  });

  it("prints a row without usage as 0, 0 and never in the usage columns", () => {
    const rows: UsageRow[] = [
      { note: note("fresh"), usage: undefined, size: size({ words: 7, tokens: 12 }) },
    ];
    expect(statsText(rows, { now })).toBe(
      [
        "NAME   USES  OFFERS  LAST USED  WORDS  TOKENS",
        "fresh  0     0       never      7      ~12",
        "",
      ].join("\n"),
    );
  });

  it("prints never in LAST USED for a row with no lastUsedAt, even when the note was offered", () => {
    const rows: UsageRow[] = [
      {
        note: note("offered-only"),
        usage: usage({ uses: 0, offers: 4, lastOfferedAt: "2026-06-01T11:00:00Z" }),
        size: size({ words: 3, tokens: 4 }),
      },
    ];
    expect(statsText(rows, { now })).toBe(
      [
        "NAME          USES  OFFERS  LAST USED  WORDS  TOKENS",
        "offered-only  0     4       never      3      ~4",
        "",
      ].join("\n"),
    );
  });

  it("prints the usageAge of lastUsedAt measured from options.now in LAST USED", () => {
    const rows: UsageRow[] = [
      {
        note: note("ops"),
        usage: usage({ uses: 1, offers: 0, lastUsedAt: "2026-06-01T11:30:00Z" }),
        size: size({ words: 1, tokens: 2 }),
      },
    ];
    expect(statsText(rows, { now })).toBe(
      [
        "NAME  USES  OFFERS  LAST USED   WORDS  TOKENS",
        "ops   1     0       30 min ago  1      ~2",
        "",
      ].join("\n"),
    );
  });

  it("prints counts and words without a thousands separator, and tokens after a ~", () => {
    const rows: UsageRow[] = [
      {
        note: note("big"),
        usage: usage({ uses: 12000, offers: 1000, lastUsedAt: "2026-06-01T11:59:30Z" }),
        size: size({ words: 1234, tokens: 56789 }),
      },
    ];
    expect(statsText(rows, { now })).toBe(
      [
        "NAME  USES   OFFERS  LAST USED  WORDS  TOKENS",
        "big   12000  1000    just now   1234   ~56789",
        "",
      ].join("\n"),
    );
  });

  it("keeps the order of the rows it is given, without sorting them by name", () => {
    const rows: UsageRow[] = [
      { note: note("zulu"), usage: undefined, size: size({ words: 1, tokens: 1 }) },
      { note: note("alpha"), usage: undefined, size: size({ words: 1, tokens: 1 }) },
    ];
    expect(statsText(rows, { now })).toBe(
      [
        "NAME   USES  OFFERS  LAST USED  WORDS  TOKENS",
        "zulu   0     0       never      1      ~1",
        "alpha  0     0       never      1      ~1",
        "",
      ].join("\n"),
    );
  });

  it("prints a note name as it is, with its case and its spaces", () => {
    const rows: UsageRow[] = [
      { note: note("My Note"), usage: undefined, size: size({ words: 1, tokens: 1 }) },
    ];
    expect(statsText(rows, { now })).toBe(
      [
        "NAME     USES  OFFERS  LAST USED  WORDS  TOKENS",
        "My Note  0     0       never      1      ~1",
        "",
      ].join("\n"),
    );
  });
});
