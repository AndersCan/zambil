import { describe, expect, test } from "vite-plus/test";
import { isExactName, rankNotes, searchWeights } from "./rank-notes.ts";
import type { PlainNote, SkillNote } from "@zambil/core/note";
import type { SearchableNote } from "./rank-notes.ts";
import type { SearchQuery } from "./search-query.ts";

function makeNote(overrides: Partial<PlainNote> = {}): PlainNote {
  return {
    kind: "note",
    name: "daily-notes",
    path: "notes/daily-notes.md",
    aliases: [],
    tags: [],
    hooks: [],
    projects: [],
    paths: [],
    triggers: [],
    expiry: { kind: "never" },
    properties: {},
    ...overrides,
  };
}

function makeQuery(overrides: Partial<SearchQuery> = {}): SearchQuery {
  return { terms: [], tags: [], hooks: [], kinds: [], paths: [], ...overrides };
}

function scoreOf(entry: SearchableNote, query: SearchQuery): number | undefined {
  const ranked = rankNotes([entry], query);
  return ranked[0]?.score;
}

describe("rankNotes", () => {
  test("returns no notes for an empty query and an empty list for no notes", () => {
    const note = makeNote();
    expect(rankNotes([], makeQuery({ terms: ["daily"] }))).toStrictEqual([]);
    expect(rankNotes([{ note, body: "daily" }], makeQuery())).toStrictEqual([]);
  });

  test("keeps the note's own object and body next to the score", () => {
    const note = makeNote({ name: "daily-notes" });
    expect(rankNotes([{ note, body: "x" }], makeQuery({ terms: ["daily"] }))).toStrictEqual([
      { note, body: "x", score: searchWeights.name },
    ]);
  });

  test("a note with a term in the alias and the body scores the alias weight, not both", () => {
    const note = makeNote({ name: "plain", aliases: ["zebra"] });
    expect(scoreOf({ note, body: "zebra" }, makeQuery({ terms: ["zebra"] }))).toBe(
      searchWeights.alias,
    );
  });

  test("a term found in the alias only scores the alias weight", () => {
    const note = makeNote({ name: "plain", aliases: ["night_owl"] });
    expect(scoreOf({ note, body: "" }, makeQuery({ terms: ["owl"] }))).toBe(searchWeights.alias);
  });

  test("a term found in the topic scores the topic weight", () => {
    const note = makeNote({ name: "plain", description: "reviewing goals" });
    expect(scoreOf({ note, body: "" }, makeQuery({ terms: ["goals"] }))).toBe(searchWeights.topic);
  });

  test("a term found only in the raw tag scores the tag weight", () => {
    const note = makeNote({ name: "plain", tags: ["#reading"] });
    expect(scoreOf({ note, body: "" }, makeQuery({ terms: ["reading"] }))).toBe(searchWeights.tag);
  });

  test("a term found in the name scores more than one found in the alias", () => {
    const named = makeNote({ name: "outline" });
    const aliased = makeNote({ name: "plain", aliases: ["outline"] });
    const nameScore = scoreOf({ note: named, body: "" }, makeQuery({ terms: ["outline"] }));
    const aliasScore = scoreOf({ note: aliased, body: "" }, makeQuery({ terms: ["outline"] }));
    expect(nameScore).toBe(searchWeights.name + searchWeights.exactName);
    expect(aliasScore).toBe(searchWeights.alias);
  });

  test("a dash in the name is a space for the name weight, not a letter", () => {
    const note = makeNote({ name: "for-loops" });
    expect(scoreOf({ note, body: "" }, makeQuery({ terms: ["for loops"] }))).toBe(
      searchWeights.name + searchWeights.exactName,
    );
    expect(scoreOf({ note, body: "" }, makeQuery({ terms: ["for-loops"] }))).toBe(
      searchWeights.name + searchWeights.exactName,
    );
  });

  test("an underscore in an alias is a space for the alias weight", () => {
    const note = makeNote({ name: "plain", aliases: ["night_owl"] });
    expect(scoreOf({ note, body: "" }, makeQuery({ terms: ["night owl"] }))).toBe(
      searchWeights.alias,
    );
  });

  test("a term matches a tag through a substring of the raw tag", () => {
    const note = makeNote({ name: "plain", tags: ["work/notes"] });
    expect(scoreOf({ note, body: "" }, makeQuery({ terms: ["notes"] }))).toBe(searchWeights.tag);
  });

  test("a term in the body adds the body weight", () => {
    const note = makeNote({ name: "plain" });
    expect(scoreOf({ note, body: "a sketch" }, makeQuery({ terms: ["sketch"] }))).toBe(
      searchWeights.body,
    );
  });

  test("each term adds its heaviest weight, so two terms add two weights", () => {
    const note = makeNote({ name: "daily-notes", aliases: ["journal"] });
    expect(scoreOf({ note, body: "" }, makeQuery({ terms: ["daily", "journal"] }))).toBe(
      searchWeights.name + searchWeights.alias,
    );
  });

  test("a note missing one of two terms is dropped even when the other term matches", () => {
    const note = makeNote({ name: "daily-notes" });
    expect(
      rankNotes([{ note, body: "" }], makeQuery({ terms: ["daily", "budget"] })),
    ).toStrictEqual([]);
  });

  test("a note with a tag matching a tags filter and a term passes both", () => {
    const note = makeNote({ name: "plain", tags: ["#work"] });
    expect(scoreOf({ note, body: "" }, makeQuery({ terms: ["plain"], tags: ["work"] }))).toBe(
      searchWeights.name + searchWeights.exactName,
    );
  });

  test("a note whose tag is written in capitals still matches a lowercase filter", () => {
    const note = makeNote({ tags: ["#Work"] });
    expect(scoreOf({ note, body: "" }, makeQuery({ tags: ["work"] }))).toBe(0);
  });

  test("a leading # in the filter is not removed, so #work does not pass a note tag work", () => {
    const note = makeNote({ tags: ["work"] });
    expect(rankNotes([{ note, body: "" }], makeQuery({ tags: ["#work"] }))).toStrictEqual([]);
  });

  test("a tag filter passes a note tag that continues after a slash, and not one that stops", () => {
    const deep = makeNote({ tags: ["work/a/b"] });
    const other = makeNote({ tags: ["work-x"] });
    expect(scoreOf({ note: deep, body: "" }, makeQuery({ tags: ["work"] }))).toBe(0);
    expect(rankNotes([{ note: other, body: "" }], makeQuery({ tags: ["work"] }))).toStrictEqual([]);
  });

  test("a hook filter needs the hook in note.hooks, and a missing hook drops the note", () => {
    const note = makeNote({ hooks: ["PreToolUse", "OnSave"] });
    expect(scoreOf({ note, body: "" }, makeQuery({ hooks: ["OnSave"] }))).toBe(0);
    expect(
      rankNotes([{ note, body: "" }], makeQuery({ hooks: ["OnSave", "OnLoad"] })),
    ).toStrictEqual([]);
  });

  test("a kind filter with several kinds needs the note's kind to be one of them", () => {
    const skill: SkillNote = { ...makeNote({ name: "review-pr" }), kind: "skill" };
    expect(rankNotes([{ note: skill, body: "" }], makeQuery({ kinds: ["note"] }))).toStrictEqual(
      [],
    );
  });

  test("a paths filter with the path lowercased finds a part of the path, and a missing part drops the note", () => {
    const note = makeNote({ path: "Notes/Work/Plan.md" });
    expect(scoreOf({ note, body: "" }, makeQuery({ paths: ["plan.md"] }))).toBe(0);
    expect(rankNotes([{ note, body: "" }], makeQuery({ paths: ["budget"] }))).toStrictEqual([]);
  });

  test("two filters both pass, and one failure drops the note whatever the other says", () => {
    const note = makeNote({ tags: ["work"], hooks: ["OnSave"] });
    expect(scoreOf({ note, body: "" }, makeQuery({ tags: ["work"], hooks: ["OnSave"] }))).toBe(0);
    expect(
      rankNotes([{ note, body: "" }], makeQuery({ tags: ["work"], hooks: ["OnLoad"] })),
    ).toStrictEqual([]);
  });

  test("a query of filters and terms adds the term score, and filters alone add 0", () => {
    const note = makeNote({ name: "daily-notes", tags: ["work"] });
    expect(scoreOf({ note, body: "" }, makeQuery({ terms: ["daily"], tags: ["work"] }))).toBe(
      searchWeights.name,
    );
  });

  test("the exact-name bonus is not added when there are no terms", () => {
    const note = makeNote({ name: "" });
    expect(scoreOf({ note, body: "" }, makeQuery({ kinds: ["note"] }))).toBe(0);
  });

  test("the exact-name bonus adds once for the joined terms, not per term", () => {
    const note = makeNote({ name: "daily-notes" });
    expect(scoreOf({ note, body: "" }, makeQuery({ terms: ["Daily", "Notes"] }))).toBe(
      searchWeights.name * 2 + searchWeights.exactName,
    );
  });

  test("a name the joined terms do not equal gets no bonus", () => {
    const note = makeNote({ name: "daily-notes" });
    expect(scoreOf({ note, body: "" }, makeQuery({ terms: ["daily", "note"] }))).toBe(
      searchWeights.name * 2,
    );
  });

  test("a note with a higher score comes first, whatever its name", () => {
    const high = makeNote({ name: "zzz", path: "notes/zzz.md" });
    const low = makeNote({ name: "aaa", path: "notes/aaa.md" });
    const ranked = rankNotes(
      [
        { note: low, body: "daily" },
        { note: high, body: "" },
      ],
      makeQuery({ terms: ["zzz"] }),
    );
    expect(ranked.map((entry) => entry.note.name)).toStrictEqual(["zzz"]);
    const both = rankNotes(
      [
        { note: low, body: "zzz" },
        { note: high, body: "zzz" },
      ],
      makeQuery({ terms: ["zzz"] }),
    );
    expect(both.map((entry) => entry.note.name)).toStrictEqual(["zzz", "aaa"]);
  });

  test("equal scores put the name that sorts first under base sensitivity first", () => {
    const beta = makeNote({ name: "beta", path: "notes/beta.md" });
    const alpha = makeNote({ name: "Alpha", path: "notes/alpha.md" });
    const ranked = rankNotes(
      [
        { note: beta, body: "" },
        { note: alpha, body: "" },
      ],
      makeQuery({ kinds: ["note"] }),
    );
    expect(ranked.map((entry) => entry.note.name)).toStrictEqual(["Alpha", "beta"]);
  });

  test("notes with the same name and path keep their input order", () => {
    const note = makeNote({ name: "same", path: "same.md" });
    const entries: SearchableNote[] = [];
    for (let index = 0; index < 2000; index += 1) {
      entries.push({ note, body: String(index) });
    }
    const ranked = rankNotes(entries, makeQuery({ kinds: ["note"] }));
    expect(ranked.map((entry) => entry.body)).toStrictEqual(entries.map((entry) => entry.body));
  });

  test("forty notes with one name come back in code unit order of their paths", () => {
    const entries: SearchableNote[] = [];
    for (let index = 0; index < 40; index += 1) {
      const digits = String((index * 7) % 40).padStart(2, "0");
      entries.push({ note: makeNote({ name: "same", path: `notes/${digits}.md` }), body: "" });
    }
    const ranked = rankNotes(entries, makeQuery({ kinds: ["note"] }));
    const paths = ranked.map((entry) => entry.note.path);
    expect(paths).toStrictEqual(
      [...paths].sort((first, second) => (first < second ? -1 : Number(first > second))),
    );
    expect(paths[0]).toBe("notes/00.md");
    expect(paths.at(-1)).toBe("notes/39.md");
  });

  test("equal scores and names put the lower path code unit first", () => {
    const upper = makeNote({ name: "same", path: "Zed.md" });
    const lower = makeNote({ name: "same", path: "alpha.md" });
    const ranked = rankNotes(
      [
        { note: lower, body: "" },
        { note: upper, body: "" },
      ],
      makeQuery({ kinds: ["note"] }),
    );
    expect(ranked.map((entry) => entry.note.path)).toStrictEqual(["Zed.md", "alpha.md"]);
  });
});

describe("isExactName", () => {
  test("is true for the name itself in any case", () => {
    expect(isExactName(makeNote({ name: "daily-notes" }), { text: "Daily-Notes" })).toBe(true);
  });

  test("is true for the name with each dash or underscore as a space", () => {
    expect(isExactName(makeNote({ name: "for_loops" }), { text: "for loops" })).toBe(true);
    expect(isExactName(makeNote({ name: "for-loops" }), { text: "for loops" })).toBe(true);
  });

  test("is false for a text that differs by one character", () => {
    expect(isExactName(makeNote({ name: "daily-notes" }), { text: "daily-note" })).toBe(false);
  });

  test("is true for a dashed name with a trailing space in the text, trimmed away", () => {
    expect(isExactName(makeNote({ name: "daily-notes" }), { text: "daily-notes " })).toBe(true);
  });

  test("is false for a name with a space when the text has a dash", () => {
    expect(isExactName(makeNote({ name: "daily notes" }), { text: "daily-notes" })).toBe(false);
  });

  test("is false for an empty text", () => {
    expect(isExactName(makeNote({ name: "daily-notes" }), { text: "   " })).toBe(false);
  });
});
