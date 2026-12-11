import { describe, expect, test } from "vite-plus/test";
import type { NoteUsage, UsageRow } from "./summarize-usage.ts";
import { summarizeUsage, usageRows } from "./summarize-usage.ts";
import type { UsageEntry, UsageReason } from "./usage-entry.ts";
import type { Note } from "../note/note.ts";
import type { NoteSize } from "./note-size.ts";

const root = "/home/dev/.config/zambil";

const at = {
  early: "2026-10-02T08:00:00.000Z",
  mid: "2026-11-15T17:30:00.000Z",
  late: "2026-12-09T07:45:00.000Z",
};

interface EntryOptions {
  reason: UsageReason;
  when: string;
  repo?: string;
}

function entry(note: string, options: EntryOptions): UsageEntry {
  return { at: options.when, repo: options.repo ?? root, note, reason: options.reason };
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

const sizes: Record<string, NoteSize> = {
  "notes/alpha.md": { words: 120, tokens: 160 },
  "notes/bravo.md": { words: 48, tokens: 64 },
  "notes/charlie.md": { words: 900, tokens: 1200 },
  "notes/deploy.md": { words: 30, tokens: 40 },
  "skills/Deploy/SKILL.md": { words: 310, tokens: 420 },
  "Z/lint.md": { words: 12, tokens: 16 },
  "a/lint.md": { words: 14, tokens: 18 },
};

function sizeAt(path: string): NoteSize {
  const size = sizes[path];
  if (size === undefined) throw new Error(`no size for ${path}`);
  return size;
}

function sizeOf(note: Note): NoteSize {
  return sizeAt(note.path);
}

describe("summarizeUsage", () => {
  test("uses counts load, named and hook entries", () => {
    const entries = [
      entry("Deploy", { reason: "load", when: at.early }),
      entry("Deploy", { reason: "named", when: at.mid }),
      entry("Deploy", { reason: "hook", when: at.late }),
    ];
    expect(summarizeUsage(entries, { root })).toStrictEqual(
      new Map<string, NoteUsage>([
        [
          "Deploy",
          {
            uses: 3,
            offers: 0,
            byReason: { load: 1, named: 1, hook: 1, offer: 0 },
            lastUsedAt: at.late,
          },
        ],
      ]),
    );
  });

  test("offers counts offer entries", () => {
    const entries = [
      entry("Deploy", { reason: "offer", when: at.early }),
      entry("Deploy", { reason: "offer", when: at.late }),
    ];
    expect(summarizeUsage(entries, { root })).toStrictEqual(
      new Map<string, NoteUsage>([
        [
          "Deploy",
          {
            uses: 0,
            offers: 2,
            byReason: { load: 0, named: 0, hook: 0, offer: 2 },
            lastOfferedAt: at.late,
          },
        ],
      ]),
    );
  });

  test("byReason counts each reason, 0 when none", () => {
    const entries = [entry("Deploy", { reason: "load", when: at.mid })];
    expect(summarizeUsage(entries, { root })).toStrictEqual(
      new Map<string, NoteUsage>([
        [
          "Deploy",
          {
            uses: 1,
            offers: 0,
            byReason: { load: 1, named: 0, hook: 0, offer: 0 },
            lastUsedAt: at.mid,
          },
        ],
      ]),
    );
  });

  test("lastUsedAt is the greatest at of a use, and an offer does not count as a use", () => {
    const entries = [
      entry("Deploy", { reason: "load", when: at.early }),
      entry("Deploy", { reason: "offer", when: at.late }),
    ];
    expect(summarizeUsage(entries, { root })).toStrictEqual(
      new Map<string, NoteUsage>([
        [
          "Deploy",
          {
            uses: 1,
            offers: 1,
            byReason: { load: 1, named: 0, hook: 0, offer: 1 },
            lastUsedAt: at.early,
            lastOfferedAt: at.late,
          },
        ],
      ]),
    );
  });

  test("lastOfferedAt is the greatest at of an offer, whatever the order of entries", () => {
    const entries = [
      entry("Deploy", { reason: "offer", when: at.late }),
      entry("Deploy", { reason: "offer", when: at.early }),
      entry("Deploy", { reason: "offer", when: at.mid }),
    ];
    expect(summarizeUsage(entries, { root })).toStrictEqual(
      new Map<string, NoteUsage>([
        [
          "Deploy",
          {
            uses: 0,
            offers: 3,
            byReason: { load: 0, named: 0, hook: 0, offer: 3 },
            lastOfferedAt: at.late,
          },
        ],
      ]),
    );
  });

  test("lastUsedAt is the greatest at of a use, whatever the order of entries", () => {
    const entries = [
      entry("Deploy", { reason: "load", when: at.late }),
      entry("Deploy", { reason: "named", when: at.early }),
      entry("Deploy", { reason: "hook", when: at.mid }),
    ];
    expect(summarizeUsage(entries, { root })).toStrictEqual(
      new Map<string, NoteUsage>([
        [
          "Deploy",
          {
            uses: 3,
            offers: 0,
            byReason: { load: 1, named: 1, hook: 1, offer: 0 },
            lastUsedAt: at.late,
          },
        ],
      ]),
    );
  });

  test("lastUsedAt is absent when there is no use", () => {
    const entries = [entry("Deploy", { reason: "offer", when: at.mid })];
    expect(summarizeUsage(entries, { root })).toStrictEqual(
      new Map<string, NoteUsage>([
        [
          "Deploy",
          {
            uses: 0,
            offers: 1,
            byReason: { load: 0, named: 0, hook: 0, offer: 1 },
            lastOfferedAt: at.mid,
          },
        ],
      ]),
    );
  });

  test("a name with no entry left has no key in the map", () => {
    const entries = [
      entry("Backup", { reason: "load", when: at.early, repo: "/home/dev/.config/zambil-old" }),
      entry("Deploy", { reason: "load", when: at.mid }),
    ];
    expect(summarizeUsage(entries, { root })).toStrictEqual(
      new Map<string, NoteUsage>([
        [
          "Deploy",
          {
            uses: 1,
            offers: 0,
            byReason: { load: 1, named: 0, hook: 0, offer: 0 },
            lastUsedAt: at.mid,
          },
        ],
      ]),
    );
  });

  test("an entry whose repo is not exactly root is left out", () => {
    const entries = [
      entry("Deploy", { reason: "load", when: at.early, repo: `${root}/` }),
      entry("Deploy", { reason: "offer", when: at.mid, repo: "/home/dev/.config/Zambil" }),
      entry("Deploy", { reason: "load", when: at.late, repo: "/home/dev/.config" }),
      entry("Deploy", { reason: "named", when: at.late, repo: "/home/dev/.config/zambil-old" }),
      entry("Deploy", { reason: "named", when: at.early }),
    ];
    expect(summarizeUsage(entries, { root })).toStrictEqual(
      new Map<string, NoteUsage>([
        [
          "Deploy",
          {
            uses: 1,
            offers: 0,
            byReason: { load: 0, named: 1, hook: 0, offer: 0 },
            lastUsedAt: at.early,
          },
        ],
      ]),
    );
  });

  test("the name is matched exactly and its case is kept", () => {
    const entries = [
      entry("Deploy", { reason: "load", when: at.mid }),
      entry("deploy", { reason: "offer", when: at.late }),
    ];
    expect(summarizeUsage(entries, { root })).toStrictEqual(
      new Map<string, NoteUsage>([
        [
          "Deploy",
          {
            uses: 1,
            offers: 0,
            byReason: { load: 1, named: 0, hook: 0, offer: 0 },
            lastUsedAt: at.mid,
          },
        ],
        [
          "deploy",
          {
            uses: 0,
            offers: 1,
            byReason: { load: 0, named: 0, hook: 0, offer: 1 },
            lastOfferedAt: at.late,
          },
        ],
      ]),
    );
  });

  test("an empty entries array gives an empty map", () => {
    expect(summarizeUsage([], { root })).toStrictEqual(new Map<string, NoteUsage>());
  });
});

describe("usageRows", () => {
  test("an empty notes array gives an empty array", () => {
    expect(usageRows([], { usage: new Map(), sizeOf })).toStrictEqual([]);
  });

  test("the input notes array is not changed", () => {
    const notes = [
      plainNote("Zeta", { path: "notes/alpha.md" }),
      plainNote("apple", { path: "notes/bravo.md" }),
      plainNote("Banana", { path: "notes/charlie.md" }),
    ];
    const before = structuredClone(notes);
    usageRows(notes, { usage: new Map(), sizeOf });
    expect(notes).toStrictEqual(before);
  });

  test("sizeOf is called once per note", () => {
    const notes = [
      plainNote("Zeta", { path: "notes/alpha.md" }),
      plainNote("apple", { path: "notes/bravo.md" }),
      plainNote("Banana", { path: "notes/charlie.md" }),
    ];
    const calls: Note[] = [];
    const rows = usageRows(notes, {
      usage: new Map(),
      sizeOf: (note) => {
        calls.push(note);
        return sizeOf(note);
      },
    });
    expect(calls).toHaveLength(3);
    expect(rows).toHaveLength(3);
  });

  test("usage is looked up by note.name exactly", () => {
    const deploy = plainNote("Deploy", { path: "notes/alpha.md" });
    const notes = [deploy];
    const usage = new Map<string, NoteUsage>([
      [
        "deploy",
        {
          uses: 2,
          offers: 0,
          byReason: { load: 2, named: 0, hook: 0, offer: 0 },
          lastUsedAt: at.late,
        },
      ],
    ]);
    expect(usageRows(notes, { usage, sizeOf })).toStrictEqual([
      { note: deploy, usage: undefined, size: sizeAt("notes/alpha.md") },
    ] satisfies UsageRow[]);
  });

  test("rows with a lastUsedAt come first, the greatest lastUsedAt first", () => {
    const alpha = plainNote("Alpha", { path: "notes/alpha.md" });
    const bravo = plainNote("Bravo", { path: "notes/bravo.md" });
    const charlie = plainNote("Charlie", { path: "notes/charlie.md" });
    const usage = new Map<string, NoteUsage>([
      [
        "Alpha",
        {
          uses: 1,
          offers: 0,
          byReason: { load: 1, named: 0, hook: 0, offer: 0 },
          lastUsedAt: at.early,
        },
      ],
      [
        "Bravo",
        {
          uses: 1,
          offers: 0,
          byReason: { load: 1, named: 0, hook: 0, offer: 0 },
          lastUsedAt: at.late,
        },
      ],
    ]);
    expect(usageRows([alpha, charlie, bravo], { usage, sizeOf })).toStrictEqual([
      { note: bravo, usage: usage.get("Bravo"), size: sizeAt("notes/bravo.md") },
      { note: alpha, usage: usage.get("Alpha"), size: sizeAt("notes/alpha.md") },
      { note: charlie, usage: undefined, size: sizeAt("notes/charlie.md") },
    ] satisfies UsageRow[]);
  });

  test("an offered-only row comes after every row with a lastUsedAt", () => {
    const used = plainNote("Used", { path: "notes/alpha.md" });
    const offered = plainNote("Offered", { path: "notes/bravo.md" });
    const plain = plainNote("Plain", { path: "notes/charlie.md" });
    const usage = new Map<string, NoteUsage>([
      [
        "Used",
        {
          uses: 1,
          offers: 0,
          byReason: { load: 1, named: 0, hook: 0, offer: 0 },
          lastUsedAt: "2026-01-03T10:00:00.000Z",
        },
      ],
      [
        "Offered",
        {
          uses: 0,
          offers: 4,
          byReason: { load: 0, named: 0, hook: 0, offer: 4 },
          lastOfferedAt: "2026-12-09T23:59:00.000Z",
        },
      ],
    ]);
    expect(usageRows([plain, offered, used], { usage, sizeOf })).toStrictEqual([
      { note: used, usage: usage.get("Used"), size: sizeAt("notes/alpha.md") },
      { note: offered, usage: usage.get("Offered"), size: sizeAt("notes/bravo.md") },
      { note: plain, usage: undefined, size: sizeAt("notes/charlie.md") },
    ] satisfies UsageRow[]);
  });

  test("rows without lastUsedAt are ordered by name with localeCompare in en, base sensitivity", () => {
    const zeta = plainNote("Zeta", { path: "notes/alpha.md" });
    const apple = plainNote("apple", { path: "notes/bravo.md" });
    const banana = plainNote("Banana", { path: "notes/charlie.md" });
    const cherry = plainNote("cherry", { path: "notes/alpha.md" });
    const usage = new Map<string, NoteUsage>([
      [
        "Zeta",
        {
          uses: 0,
          offers: 1,
          byReason: { load: 0, named: 0, hook: 0, offer: 1 },
          lastOfferedAt: at.mid,
        },
      ],
      [
        "Banana",
        {
          uses: 0,
          offers: 1,
          byReason: { load: 0, named: 0, hook: 0, offer: 1 },
          lastOfferedAt: at.early,
        },
      ],
    ]);
    expect(usageRows([zeta, cherry, banana, apple], { usage, sizeOf })).toStrictEqual([
      { note: apple, usage: undefined, size: sizeAt("notes/bravo.md") },
      { note: banana, usage: usage.get("Banana"), size: sizeAt("notes/charlie.md") },
      { note: cherry, usage: undefined, size: sizeAt("notes/alpha.md") },
      { note: zeta, usage: usage.get("Zeta"), size: sizeAt("notes/alpha.md") },
    ] satisfies UsageRow[]);
  });

  test("ties on note.name are ordered by note.path with plain <", () => {
    const upper = plainNote("Deploy", { path: "skills/Deploy/SKILL.md" });
    const lower = plainNote("deploy", { path: "notes/deploy.md" });
    expect(usageRows([upper, lower], { usage: new Map(), sizeOf })).toStrictEqual([
      { note: lower, usage: undefined, size: sizeAt("notes/deploy.md") },
      { note: upper, usage: undefined, size: sizeAt("skills/Deploy/SKILL.md") },
    ] satisfies UsageRow[]);
  });

  test("note.path is compared with plain <, not localeCompare", () => {
    const capital = plainNote("Lint", { path: "Z/lint.md" });
    const lower = plainNote("Lint", { path: "a/lint.md" });
    expect(usageRows([lower, capital], { usage: new Map(), sizeOf })).toStrictEqual([
      { note: capital, usage: undefined, size: sizeAt("Z/lint.md") },
      { note: lower, usage: undefined, size: sizeAt("a/lint.md") },
    ] satisfies UsageRow[]);
  });

  test("ties on lastUsedAt are ordered by note.name", () => {
    const review = plainNote("Review", { path: "notes/alpha.md" });
    const build = plainNote("build", { path: "notes/bravo.md" });
    const usage = new Map<string, NoteUsage>([
      [
        "Review",
        {
          uses: 1,
          offers: 0,
          byReason: { load: 1, named: 0, hook: 0, offer: 0 },
          lastUsedAt: at.mid,
        },
      ],
      [
        "build",
        {
          uses: 1,
          offers: 0,
          byReason: { load: 1, named: 0, hook: 0, offer: 0 },
          lastUsedAt: at.mid,
        },
      ],
    ]);
    expect(usageRows([review, build], { usage, sizeOf })).toStrictEqual([
      { note: build, usage: usage.get("build"), size: sizeAt("notes/bravo.md") },
      { note: review, usage: usage.get("Review"), size: sizeAt("notes/alpha.md") },
    ] satisfies UsageRow[]);
  });
});

/**
 * UNDECIDED: map key order; an empty note name as a key; a non-absolute root; sizeOf call order;
 * two notes with equal name and path; an empty-string lastUsedAt counting as present.
 */
