import { describe, expect, test } from "vite-plus/test";
import { readSearchBodies, visibleBody } from "./search-body.ts";
import type { Note } from "@zambil/core/note";
import type { ReadNoteFile } from "../server/host-types.ts";

function plainNote(path: string): Note {
  return {
    kind: "note",
    name: path,
    path,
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

function readFrom(files: Map<string, string>): ReadNoteFile {
  return (path) => files.get(path);
}

describe("visibleBody contract", () => {
  describe("rule 1: the search text is read from the note after its frontmatter", () => {
    test("the frontmatter is not in the body", () => {
      expect(visibleBody("---\ntags: draft\n---\n# Title\nBody text")).toEqual(
        "# Title\nBody text",
      );
    });
  });

  describe("rule 2: Obsidian comments are removed from text lines", () => {
    test("a %% comment inside a text line is removed and the rest of the line is kept", () => {
      expect(visibleBody("Visible%%hidden%% line")).toEqual("Visible line");
    });

    test("a text line that is only a comment is kept as an empty line", () => {
      expect(visibleBody("Before\n%%note%%\nAfter")).toEqual("Before\n\nAfter");
    });
  });

  describe("rule 3: each text line is kept, blank ones too", () => {
    test("text lines, including a blank one between them, are all kept in order", () => {
      expect(visibleBody("First line\n\nThird line")).toEqual("First line\n\nThird line");
    });
  });

  describe("rule 4: a code line is kept when its fence is inside", () => {
    test("the lines of a fenced block are kept as written, indentation included", () => {
      expect(visibleBody("```ts\nconst a = 1;\n  return a;\n```")).toEqual(
        "const a = 1;\n  return a;",
      );
    });

    test("a %% mark inside a code line is code and stays", () => {
      expect(visibleBody("```\nkeep %%this%% as is\n```")).toEqual("keep %%this%% as is");
    });
  });

  describe("rule 5: fence lines are left out", () => {
    test("an empty fenced block leaves neither its opening nor its closing line", () => {
      expect(visibleBody("Intro\n```\n```\nOutro")).toEqual("Intro\nOutro");
    });
  });

  describe("rule 6: kept lines are joined with a newline, in order, with no newline at the end", () => {
    test("text and code lines are joined in order with no fence lines between them", () => {
      expect(visibleBody("Title\n```js\nlet a;\n```\nEnd")).toEqual("Title\nlet a;\nEnd");
    });

    test("the joined lines have no newline at the end", () => {
      expect(visibleBody("Line one\nLine two")).toEqual("Line one\nLine two");
    });
  });

  describe("rule 7: every newline at the end of the joined lines is removed", () => {
    test("a file that ends in a newline gives no trailing empty line", () => {
      expect(visibleBody("Line one\nLine two\n")).toEqual("Line one\nLine two");
    });

    test("several newlines at the end are all removed, leaving the last text", () => {
      expect(visibleBody("Line one\n\n")).toEqual("Line one");
    });
  });

  describe("boundary: no kept lines gives an empty string", () => {
    test("empty content gives an empty string", () => {
      expect(visibleBody("")).toEqual("");
    });

    test("frontmatter alone gives an empty string", () => {
      expect(visibleBody("---\ntags: draft\n---\n")).toEqual("");
    });

    test("a fenced block with no code lines gives an empty string", () => {
      expect(visibleBody("```\n```")).toEqual("");
    });
  });
});

describe("readSearchBodies contract", () => {
  describe("rule 1: the map is keyed by note.path", () => {
    test("each note's search text is stored under its own path", () => {
      const notes = [plainNote("projects/zambil/search.md"), plainNote("journal/2026-12-01.md")];
      const files = new Map([
        ["projects/zambil/search.md", "Search plan"],
        ["journal/2026-12-01.md", "Shipped the search page"],
      ]);
      expect(readSearchBodies(notes, { read: readFrom(files) })).toEqual(
        new Map([
          ["projects/zambil/search.md", "Search plan"],
          ["journal/2026-12-01.md", "Shipped the search page"],
        ]),
      );
    });
  });

  describe("rule 2: each value is visibleBody of the file read for that path", () => {
    test("frontmatter, a comment, and a fenced block are handled as visibleBody handles them", () => {
      const notes = [plainNote("notes/recipes.md"), plainNote("notes/blank.md")];
      const files = new Map([
        [
          "notes/recipes.md",
          "---\ntags: food\n---\nSoup%%draft%% recipe\n```bash\nmake\n```\nServe hot",
        ],
        ["notes/blank.md", "```\n```"],
      ]);
      expect(readSearchBodies(notes, { read: readFrom(files) })).toEqual(
        new Map([
          ["notes/recipes.md", "Soup recipe\nmake\nServe hot"],
          ["notes/blank.md", ""],
        ]),
      );
    });
  });

  describe("rule 3: a note whose file reads as undefined gets an empty string", () => {
    test("a missing file gives an empty string under its path, other notes are unaffected", () => {
      const notes = [plainNote("notes/moved.md"), plainNote("notes/here.md")];
      const files = new Map([["notes/here.md", "Still here"]]);
      expect(readSearchBodies(notes, { read: readFrom(files) })).toEqual(
        new Map([
          ["notes/moved.md", ""],
          ["notes/here.md", "Still here"],
        ]),
      );
    });
  });

  describe("rule 4: every note is read once, when the function is called", () => {
    test("read is called exactly once for each note's path", () => {
      const notes = [plainNote("notes/a.md"), plainNote("notes/b.md")];
      const files = new Map([
        ["notes/a.md", "Alpha"],
        ["notes/b.md", "Beta"],
      ]);
      const calls: string[] = [];
      const read: ReadNoteFile = (path) => {
        calls.push(path);
        return files.get(path);
      };
      readSearchBodies(notes, { read });
      expect(calls.sort()).toEqual(["notes/a.md", "notes/b.md"]);
    });
  });

  describe("rule 5: there is no size limit", () => {
    test("a long note is read whole, with every line kept", () => {
      const content = Array.from(
        { length: 5000 },
        (_, index) => `Log line ${index} of the run`,
      ).join("\n");
      const files = new Map([["notes/long.md", content]]);
      expect(readSearchBodies([plainNote("notes/long.md")], { read: readFrom(files) })).toEqual(
        new Map([["notes/long.md", content]]),
      );
    });
  });

  describe("boundary: no notes gives an empty map", () => {
    test("an empty list of notes gives an empty map", () => {
      expect(readSearchBodies([], { read: () => undefined })).toEqual(new Map());
    });
  });
});
