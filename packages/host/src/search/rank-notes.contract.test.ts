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

describe("rankNotes contract", () => {
  test("a query with no terms and no filters matches nothing", () => {
    const notes: SearchableNote[] = [{ note: makeNote(), body: "plan the day" }];
    expect(rankNotes(notes, makeQuery())).toEqual([]);
  });

  describe("filters: a note must pass every filter", () => {
    test("a tags entry passes a note tag equal to it", () => {
      const note = makeNote({ tags: ["work"] });
      expect(rankNotes([{ note, body: "" }], makeQuery({ tags: ["work"] }))).toEqual([
        { note, body: "", score: 0 },
      ]);
    });

    test("a note tag is lowercased and loses one leading #, so #Work passes work", () => {
      const note = makeNote({ tags: ["#Work"] });
      expect(rankNotes([{ note, body: "" }], makeQuery({ tags: ["work"] }))).toEqual([
        { note, body: "", score: 0 },
      ]);
    });

    test("only one leading # is removed from a note tag, so ##work does not pass work", () => {
      const note = makeNote({ tags: ["##work"] });
      expect(rankNotes([{ note, body: "" }], makeQuery({ tags: ["work"] }))).toEqual([]);
    });

    test("a note tag passes an entry when it continues after a slash", () => {
      const note = makeNote({ tags: ["work/notes"] });
      expect(rankNotes([{ note, body: "" }], makeQuery({ tags: ["work"] }))).toEqual([
        { note, body: "", score: 0 },
      ]);
    });

    test("a note tag that only starts with the entry text does not pass it", () => {
      const note = makeNote({ tags: ["workshop"] });
      expect(rankNotes([{ note, body: "" }], makeQuery({ tags: ["work"] }))).toEqual([]);
    });

    test("a tags entry is compared as given, so Work does not pass a note tag work", () => {
      const note = makeNote({ tags: ["work"] });
      expect(rankNotes([{ note, body: "" }], makeQuery({ tags: ["Work"] }))).toEqual([]);
    });

    test("each tags entry needs one of the note's tags: both present passes", () => {
      const note = makeNote({ tags: ["alpha", "beta"] });
      expect(rankNotes([{ note, body: "" }], makeQuery({ tags: ["alpha", "beta"] }))).toEqual([
        { note, body: "", score: 0 },
      ]);
    });

    test("each tags entry needs one of the note's tags: a missing entry leaves the note out", () => {
      const note = makeNote({ tags: ["alpha", "beta"] });
      expect(rankNotes([{ note, body: "" }], makeQuery({ tags: ["alpha", "gamma"] }))).toEqual([]);
    });

    test("a hooks entry passes when it is in note.hooks exactly", () => {
      const note = makeNote({ hooks: ["PreToolUse"] });
      expect(rankNotes([{ note, body: "" }], makeQuery({ hooks: ["PreToolUse"] }))).toEqual([
        { note, body: "", score: 0 },
      ]);
    });

    test("a hooks entry that differs in case from note.hooks leaves the note out", () => {
      const note = makeNote({ hooks: ["PreToolUse"] });
      expect(rankNotes([{ note, body: "" }], makeQuery({ hooks: ["pretooluse"] }))).toEqual([]);
    });

    test("a kinds entry equal to note.kind passes", () => {
      const note: SkillNote = {
        ...makeNote({ name: "review-pr", path: "skills/review-pr/SKILL.md" }),
        kind: "skill",
      };
      expect(rankNotes([{ note, body: "" }], makeQuery({ kinds: ["skill"] }))).toEqual([
        { note, body: "", score: 0 },
      ]);
    });

    test("a kinds entry other than note.kind leaves the note out", () => {
      const note: SkillNote = {
        ...makeNote({ name: "review-pr", path: "skills/review-pr/SKILL.md" }),
        kind: "skill",
      };
      expect(rankNotes([{ note, body: "" }], makeQuery({ kinds: ["note"] }))).toEqual([]);
    });

    test("a paths entry is found in note.path lowercased", () => {
      const note = makeNote({ path: "Notes/Work/Plan.md" });
      expect(rankNotes([{ note, body: "" }], makeQuery({ paths: ["work/plan"] }))).toEqual([
        { note, body: "", score: 0 },
      ]);
    });

    test("a paths entry is compared as given, so Work is not found in the lowercased path", () => {
      const note = makeNote({ path: "Notes/Work/Plan.md" });
      expect(rankNotes([{ note, body: "" }], makeQuery({ paths: ["Work"] }))).toEqual([]);
    });

    test("every filter must pass, so a passing tag does not save a failing kind", () => {
      const note = makeNote({ tags: ["work"] });
      expect(
        rankNotes([{ note, body: "" }], makeQuery({ tags: ["work"], kinds: ["skill"] })),
      ).toEqual([]);
    });

    test("a query of filters alone gives every passing note the score 0", () => {
      const note = makeNote({ tags: ["work"] });
      expect(rankNotes([{ note, body: "" }], makeQuery({ kinds: ["note"] }))).toEqual([
        { note, body: "", score: 0 },
      ]);
    });
  });

  describe("terms: every term must occur in at least one field", () => {
    test("a term found in no field leaves the note out", () => {
      const note = makeNote({ name: "daily-notes" });
      expect(
        rankNotes(
          [{ note, body: "ship the release" }],
          makeQuery({ terms: ["release", "budget"] }),
        ),
      ).toEqual([]);
    });

    test("each term may be found in a different field", () => {
      const note = makeNote({ name: "daily-notes" });
      expect(
        rankNotes([{ note, body: "remember the milk" }], makeQuery({ terms: ["daily", "milk"] })),
      ).toEqual([
        { note, body: "remember the milk", score: searchWeights.name + searchWeights.body },
      ]);
    });

    test("name is matched with each dash as a space: for loops finds for-loops", () => {
      const note = makeNote({ name: "for-loops" });
      expect(rankNotes([{ note, body: "" }], makeQuery({ terms: ["for loops"] }))).toEqual([
        { note, body: "", score: searchWeights.name + searchWeights.exactName },
      ]);
    });

    test("name is matched with each underscore as a space: for loops finds for_loops", () => {
      const note = makeNote({ name: "for_loops" });
      expect(rankNotes([{ note, body: "" }], makeQuery({ terms: ["for loops"] }))).toEqual([
        { note, body: "", score: searchWeights.name + searchWeights.exactName },
      ]);
    });

    test("an alias is matched at the alias weight, with an underscore as a space", () => {
      const note = makeNote({ name: "daily-notes", aliases: ["night_owl"] });
      expect(rankNotes([{ note, body: "" }], makeQuery({ terms: ["night owl"] }))).toEqual([
        { note, body: "", score: searchWeights.alias },
      ]);
    });

    test("a description is a topic text at the topic weight", () => {
      const note = makeNote({ name: "daily-notes", description: "Weekly planning" });
      expect(rankNotes([{ note, body: "" }], makeQuery({ terms: ["planning"] }))).toEqual([
        { note, body: "", score: searchWeights.topic },
      ]);
    });

    test("a trigger is a topic text at the topic weight when the note has no description", () => {
      const note = makeNote({ name: "daily-notes", triggers: ["when reviewing goals"] });
      expect(rankNotes([{ note, body: "" }], makeQuery({ terms: ["reviewing"] }))).toEqual([
        { note, body: "", score: searchWeights.topic },
      ]);
    });

    test("a note tag is matched at the tag weight, as the raw tag", () => {
      const note = makeNote({ name: "daily-notes", tags: ["#reading"] });
      expect(rankNotes([{ note, body: "" }], makeQuery({ terms: ["reading"] }))).toEqual([
        { note, body: "", score: searchWeights.tag },
      ]);
    });

    test("the body is matched at the body weight", () => {
      const note = makeNote({ name: "daily-notes" });
      expect(
        rankNotes([{ note, body: "Sketch the outline" }], makeQuery({ terms: ["outline"] })),
      ).toEqual([{ note, body: "Sketch the outline", score: searchWeights.body }]);
    });

    test("a term matches regardless of case", () => {
      const note = makeNote({ name: "daily-notes" });
      expect(
        rankNotes([{ note, body: "Sketch the Outline" }], makeQuery({ terms: ["OUTLINE"] })),
      ).toEqual([{ note, body: "Sketch the Outline", score: searchWeights.body }]);
    });

    test("a term scores only the heaviest field it is found in", () => {
      const note = makeNote({
        name: "weekly-review",
        description: "Weekly planning",
      });
      expect(rankNotes([{ note, body: "weekly notes" }], makeQuery({ terms: ["weekly"] }))).toEqual(
        [{ note, body: "weekly notes", score: searchWeights.name }],
      );
    });

    test("each term adds its own weight to the score", () => {
      const note = makeNote({ name: "daily-notes", tags: ["#reading"] });
      expect(
        rankNotes(
          [{ note, body: "Sketch the outline" }],
          makeQuery({ terms: ["outline", "reading"] }),
        ),
      ).toEqual([
        { note, body: "Sketch the outline", score: searchWeights.body + searchWeights.tag },
      ]);
    });
  });

  describe("score: exactName is added once when the joined terms equal the name", () => {
    test("terms joined with one space, lowercased, equal the lowercased name: Daily-Notes adds exactName", () => {
      const note = makeNote({ name: "daily-notes" });
      expect(rankNotes([{ note, body: "" }], makeQuery({ terms: ["Daily-Notes"] }))).toEqual([
        { note, body: "", score: searchWeights.name + searchWeights.exactName },
      ]);
    });

    test("two terms joined with one space equal the name with its dash as a space", () => {
      const note = makeNote({ name: "daily-notes" });
      expect(rankNotes([{ note, body: "" }], makeQuery({ terms: ["daily", "notes"] }))).toEqual([
        {
          note,
          body: "",
          score: searchWeights.name * 2 + searchWeights.exactName,
        },
      ]);
    });

    test("two terms joined with one space equal the name with its underscore as a space", () => {
      const note = makeNote({ name: "for_loops" });
      expect(rankNotes([{ note, body: "" }], makeQuery({ terms: ["for", "loops"] }))).toEqual([
        {
          note,
          body: "",
          score: searchWeights.name * 2 + searchWeights.exactName,
        },
      ]);
    });

    test("exactName is not added when the joined terms differ from the name", () => {
      const note = makeNote({ name: "daily-notes" });
      expect(rankNotes([{ note, body: "" }], makeQuery({ terms: ["daily"] }))).toEqual([
        { note, body: "", score: searchWeights.name },
      ]);
    });

    test("terms join with exactly one space, so a double space does not form the spaced name", () => {
      const note = makeNote({ name: "daily-notes" });
      expect(
        rankNotes([{ note, body: "daily  notes" }], makeQuery({ terms: ["daily  notes"] })),
      ).toEqual([{ note, body: "daily  notes", score: searchWeights.name }]);
    });
  });

  describe("order: score, then name by localeCompare base, then path by code unit order", () => {
    test("a higher score comes before a lower one, whatever the input order", () => {
      const weekly = makeNote({ name: "weekly-plan", path: "notes/weekly-plan.md" });
      const log = makeNote({ name: "daily-log", path: "notes/daily-log.md" });
      expect(
        rankNotes(
          [
            { note: log, body: "weekly digest" },
            { note: weekly, body: "" },
          ],
          makeQuery({ terms: ["weekly"] }),
        ),
      ).toEqual([
        { note: weekly, body: "", score: searchWeights.name },
        { note: log, body: "weekly digest", score: searchWeights.body },
      ]);
    });

    test("equal scores order by name with localeCompare base, so case is ignored", () => {
      const upper = makeNote({ name: "Beta", path: "notes/Beta.md" });
      const lower = makeNote({ name: "alpha", path: "notes/alpha.md" });
      expect(
        rankNotes(
          [
            { note: upper, body: "" },
            { note: lower, body: "" },
          ],
          makeQuery({ kinds: ["note"] }),
        ),
      ).toEqual([
        { note: lower, body: "", score: 0 },
        { note: upper, body: "", score: 0 },
      ]);
    });

    test("equal scores and names under base sensitivity order by path in code unit order", () => {
      const accented = makeNote({ name: "résumé", path: "notes/resume.md" });
      const plain = makeNote({ name: "resume", path: "Notes/resume.md" });
      expect(
        rankNotes(
          [
            { note: accented, body: "" },
            { note: plain, body: "" },
          ],
          makeQuery({ kinds: ["note"] }),
        ),
      ).toEqual([
        { note: plain, body: "", score: 0 },
        { note: accented, body: "", score: 0 },
      ]);
    });
  });
});

describe("isExactName contract", () => {
  test("the text and the name are compared lowercased on both sides", () => {
    const note = makeNote({ name: "Daily-Notes" });
    expect(isExactName(note, { text: "DAILY-NOTES" })).toBe(true);
  });

  test("a dash in the name matches a space in the text", () => {
    const note = makeNote({ name: "for-loops" });
    expect(isExactName(note, { text: "For Loops" })).toBe(true);
  });

  test("an underscore in the name matches a space in the text", () => {
    const note = makeNote({ name: "for_loops" });
    expect(isExactName(note, { text: "for loops" })).toBe(true);
  });

  test("each dash in the name becomes one space: two dashes match two spaces", () => {
    const note = makeNote({ name: "release--notes" });
    expect(isExactName(note, { text: "release  notes" })).toBe(true);
  });

  test("each dash in the name becomes one space: two dashes do not match one space", () => {
    const note = makeNote({ name: "release--notes" });
    expect(isExactName(note, { text: "release notes" })).toBe(false);
  });

  test("the text is trimmed before it is compared", () => {
    const note = makeNote({ name: "daily-notes" });
    expect(isExactName(note, { text: "  Daily-Notes  " })).toBe(true);
  });

  test("a part of the name does not match", () => {
    const note = makeNote({ name: "daily-notes" });
    expect(isExactName(note, { text: "daily" })).toBe(false);
  });
});
