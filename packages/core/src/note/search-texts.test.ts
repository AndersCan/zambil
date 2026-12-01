import { describe, expect, test } from "vite-plus/test";
import { nameTextsOf, searchTextsOf } from "./search-texts.ts";
import type { PlainNote } from "./note.ts";

function note(fields: Partial<PlainNote>): PlainNote {
  return {
    kind: "note",
    name: "counter",
    path: "counter.md",
    aliases: [],
    tags: [],
    hooks: [],
    tools: [],
    projects: [],
    paths: [],
    triggers: [],
    expiry: { kind: "never" },
    properties: {},
    ...fields,
  };
}

describe("searchTextsOf", () => {
  test("lists the description, the triggers, then the name and the aliases as words", () => {
    const texts = searchTextsOf(
      note({
        name: "for-loops",
        description: "How to loop.",
        triggers: ["iterate"],
        aliases: ["loop_style", "loops"],
      }),
    );
    expect(texts).toEqual(["How to loop.", "iterate", "for loops", "loop style", "loops"]);
  });

  test("lists a trigger and the name of a note with no description", () => {
    expect(searchTextsOf(note({ triggers: ["tally"] }))).toEqual(["tally", "counter"]);
  });

  test("lists nothing for a note with no description and no trigger, whatever its name", () => {
    expect(searchTextsOf(note({ aliases: ["tally"] }))).toEqual([]);
  });
});

describe("nameTextsOf", () => {
  test("turns hyphens and underscores into spaces", () => {
    expect(nameTextsOf(note({ name: "a-b_c" }))).toEqual(["a b c"]);
  });
});
