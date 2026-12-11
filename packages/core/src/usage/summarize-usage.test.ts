import { describe, expect, test } from "vite-plus/test";
import { summarizeUsage, usageRows } from "./summarize-usage.ts";
import type { Note } from "../note/note.ts";
import type { NoteSize } from "./note-size.ts";
import type { NoteUsage } from "./summarize-usage.ts";
import type { UsageEntry } from "./usage-entry.ts";

const root = "/home/dev/.config/zambil";
const otherRoot = "/home/dev/.config/zambil-old";

const at = {
  early: "2026-10-02T08:00:00.000Z",
  mid: "2026-11-15T17:30:00.000Z",
  late: "2026-12-09T07:45:00.000Z",
};

interface LoadOptions {
  when: string;
  repo: string;
}

function load(note: string, options: LoadOptions): UsageEntry {
  return { at: options.when, repo: options.repo, note, reason: "load" };
}

interface PlainNoteOptions {
  path: string;
}

function plainNote(name: string, options: PlainNoteOptions): Note {
  return {
    kind: "note",
    name,
    path: options.path,
    description: `${name} steps`,
    aliases: [],
    tags: ["ops"],
    hooks: [],
    projects: [],
    paths: [],
    triggers: [],
    expiry: { kind: "never" },
    whenExpired: "Ask the owner before using it",
    properties: {},
  };
}

interface UsedUsageOptions {
  lastUsedAt: string;
}

function usedUsage(options: UsedUsageOptions): NoteUsage {
  return {
    uses: 1,
    offers: 0,
    byReason: { load: 1, named: 0, hook: 0, offer: 0 },
    lastUsedAt: options.lastUsedAt,
  };
}

const size: NoteSize = { words: 10, tokens: 13 };

function sizeOf(): NoteSize {
  return size;
}

describe("summarizeUsage extra cases", () => {
  test("entries from other repos only give an empty map", () => {
    const entries = [load("Deploy", { when: at.early, repo: otherRoot })];
    expect(summarizeUsage(entries, { root })).toStrictEqual(new Map<string, NoteUsage>());
  });

  test("the input entries array is not changed", () => {
    const entries = [
      load("Deploy", { when: at.late, repo: root }),
      load("Deploy", { when: at.early, repo: root }),
    ];
    const before = structuredClone(entries);
    summarizeUsage(entries, { root });
    expect(entries).toStrictEqual(before);
  });
});

describe("usageRows extra cases", () => {
  test("an offered-only note sorts after a used note, whatever the input order", () => {
    const used = plainNote("Used", { path: "notes/a.md" });
    const offeredOnly = plainNote("Aardvark", { path: "notes/b.md" });
    const usage = new Map<string, NoteUsage>([
      [
        "Aardvark",
        {
          uses: 0,
          offers: 1,
          byReason: { load: 0, named: 0, hook: 0, offer: 1 },
          lastOfferedAt: at.late,
        },
      ],
      ["Used", usedUsage({ lastUsedAt: at.early })],
    ]);
    const names = usageRows([offeredOnly, used], { usage, sizeOf }).map((row) => row.note.name);
    expect(names).toStrictEqual(["Used", "Aardvark"]);
  });

  test("a mixed input is ordered by lastUsedAt, then unused rows by name", () => {
    const notes = [
      plainNote("delta", { path: "notes/d.md" }),
      plainNote("Bravo", { path: "notes/b.md" }),
      plainNote("alpha", { path: "notes/a.md" }),
      plainNote("Charlie", { path: "notes/c.md" }),
      plainNote("echo", { path: "notes/e.md" }),
    ];
    const usage = new Map<string, NoteUsage>([
      ["Charlie", usedUsage({ lastUsedAt: at.early })],
      ["echo", usedUsage({ lastUsedAt: at.late })],
      ["Bravo", usedUsage({ lastUsedAt: at.mid })],
    ]);
    const names = usageRows(notes, { usage, sizeOf }).map((row) => row.note.name);
    expect(names).toStrictEqual(["echo", "Bravo", "Charlie", "alpha", "delta"]);
  });

  test("rows used at the same time go by name, whichever comes first in the input", () => {
    const alpha = plainNote("alpha", { path: "alpha.md" });
    const zeta = plainNote("zeta", { path: "zeta.md" });
    const usedAt = "2026-01-01T00:00:00.000Z";
    const usage = new Map([
      ["alpha", usedUsage({ lastUsedAt: usedAt })],
      ["zeta", usedUsage({ lastUsedAt: usedAt })],
    ]);
    const forward = usageRows([alpha, zeta], { usage, sizeOf });
    const backward = usageRows([zeta, alpha], { usage, sizeOf });
    expect([forward, backward].map((rows) => rows.map((row) => row.note.name))).toStrictEqual([
      ["alpha", "zeta"],
      ["alpha", "zeta"],
    ]);
  });

  test("a used row comes before an unused row given ahead of it", () => {
    const idle = plainNote("idle", { path: "idle.md" });
    const used = plainNote("used", { path: "used.md" });
    const usage = new Map([["used", usedUsage({ lastUsedAt: "2026-01-01T00:00:00.000Z" })]]);
    const rows = usageRows([idle, used], { usage, sizeOf });
    expect(rows.map((row) => row.note.name)).toStrictEqual(["used", "idle"]);
  });

  test("rows with the same name and path keep their order", () => {
    const first = plainNote("Same", { path: "notes/same.md" });
    const second = plainNote("Same", { path: "notes/same.md" });
    const rows = usageRows([first, second], { usage: new Map(), sizeOf });
    expect(rows.map((row) => row.note)).toStrictEqual([first, second]);
  });
});
