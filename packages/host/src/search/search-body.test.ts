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

describe("visibleBody", () => {
  test("keeps text lines, joined with newlines", () => {
    expect(visibleBody("Alpha\nBeta")).toEqual("Alpha\nBeta");
  });

  test("drops the frontmatter before the body", () => {
    expect(visibleBody("---\ntags: a\n---\nBody")).toEqual("Body");
  });

  test("removes a comment that is inside a text line", () => {
    expect(visibleBody("a%%x%%b")).toEqual("ab");
  });

  test("keeps the inside lines of a fenced block and drops its fence lines", () => {
    expect(visibleBody("```\nline\n```")).toEqual("line");
  });

  test("keeps a comment mark inside code", () => {
    expect(visibleBody("```\n%%kept%%\n```")).toEqual("%%kept%%");
  });

  test("removes every newline at the end, and keeps a blank line in the middle", () => {
    expect(visibleBody("A\n\nB\n\n\n")).toEqual("A\n\nB");
  });

  test("gives an empty string when nothing is kept", () => {
    expect(visibleBody("")).toEqual("");
  });

  test("a file that is only a newline gives an empty string", () => {
    expect(visibleBody("\n")).toEqual("");
  });
});

describe("readSearchBodies", () => {
  test("stores each note's visible body under its path", () => {
    const files = new Map([
      ["a.md", "---\nk: v\n---\nOne%%c%%"],
      ["b.md", "```\ncode\n```\nTwo\n"],
    ]);
    const bodies = readSearchBodies([plainNote("a.md"), plainNote("b.md")], {
      read: (path) => files.get(path),
    });
    expect(bodies).toEqual(
      new Map([
        ["a.md", "One"],
        ["b.md", "code\nTwo"],
      ]),
    );
  });

  test("gives an empty string for a note whose file is missing", () => {
    const bodies = readSearchBodies([plainNote("gone.md")], { read: () => undefined });
    expect(bodies).toEqual(new Map([["gone.md", ""]]));
  });

  test("reads each note's path exactly once", () => {
    const calls: string[] = [];
    const read: ReadNoteFile = (path) => {
      calls.push(path);
      return "x";
    };
    readSearchBodies([plainNote("p.md"), plainNote("q.md")], { read });
    expect(calls).toEqual(["p.md", "q.md"]);
  });

  test("gives an empty map for no notes, without reading", () => {
    const calls: string[] = [];
    const bodies = readSearchBodies([], {
      read: (path) => {
        calls.push(path);
        return "x";
      },
    });
    expect(bodies).toEqual(new Map());
    expect(calls).toEqual([]);
  });
});
