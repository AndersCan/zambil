import {
  buildNoteTree,
  countNotes,
  findFolder,
  type NoteFolder,
  type PlacedNote,
} from "./note-tree.ts";
import { describe, expect, test } from "vite-plus/test";

function note(path: string): PlacedNote {
  return {
    path,
    name: path.slice(path.lastIndexOf("/") + 1),
    href: `/${path}`,
    description: undefined,
    tags: [],
    hooks: [],
  };
}

describe("buildNoteTree", () => {
  test("an empty note list gives the root with no folders and no notes", () => {
    expect(buildNoteTree([])).toStrictEqual({ name: "", path: "", folders: [], notes: [] });
  });

  test("a note with no slash sits in the root", () => {
    const a = note("a.md");
    expect(buildNoteTree([a])).toStrictEqual({ name: "", path: "", folders: [], notes: [a] });
  });

  test("a note's folder is the path before its last slash", () => {
    const deploy = note("ops/deploy.md");
    expect(buildNoteTree([deploy])).toStrictEqual({
      name: "",
      path: "",
      folders: [{ name: "ops", path: "ops", folders: [], notes: [deploy] }],
      notes: [],
    });
  });

  test("each segment of a nested path is its own folder", () => {
    const c = note("a/b/c.md");
    expect(buildNoteTree([c])).toStrictEqual({
      name: "",
      path: "",
      folders: [
        {
          name: "a",
          path: "a",
          folders: [{ name: "b", path: "a/b", folders: [], notes: [c] }],
          notes: [],
        },
      ],
      notes: [],
    });
  });

  test("a folder holds its own notes and its subfolders", () => {
    const x = note("a/x.md");
    const y = note("a/b/y.md");
    expect(buildNoteTree([x, y])).toStrictEqual({
      name: "",
      path: "",
      folders: [
        {
          name: "a",
          path: "a",
          folders: [{ name: "b", path: "a/b", folders: [], notes: [y] }],
          notes: [x],
        },
      ],
      notes: [],
    });
  });

  test("a SKILL.md note sits in the folder one level above its own folder", () => {
    const skillNote = note("skills/foo/SKILL.md");
    expect(buildNoteTree([skillNote])).toStrictEqual({
      name: "",
      path: "",
      folders: [{ name: "skills", path: "skills", folders: [], notes: [skillNote] }],
      notes: [],
    });
  });

  test("a SKILL.md note in a top-level folder sits in the root", () => {
    const skillNote = note("foo/SKILL.md");
    expect(buildNoteTree([skillNote])).toStrictEqual({
      name: "",
      path: "",
      folders: [],
      notes: [skillNote],
    });
  });

  test("a bare SKILL.md at the repo root stays in the root", () => {
    const skillNote = note("SKILL.md");
    expect(buildNoteTree([skillNote])).toStrictEqual({
      name: "",
      path: "",
      folders: [],
      notes: [skillNote],
    });
  });

  test("only the exact last segment SKILL.md gets the one-level-up rule", () => {
    const skillNote = note("skills/foo/skill.md");
    expect(buildNoteTree([skillNote])).toStrictEqual({
      name: "",
      path: "",
      folders: [
        {
          name: "skills",
          path: "skills",
          folders: [{ name: "foo", path: "skills/foo", folders: [], notes: [skillNote] }],
          notes: [],
        },
      ],
      notes: [],
    });
  });

  test("folder names keep their case, so A and a are two folders with A first", () => {
    const upper = note("A/x.md");
    const lower = note("a/y.md");
    expect(buildNoteTree([lower, upper])).toStrictEqual({
      name: "",
      path: "",
      folders: [
        { name: "A", path: "A", folders: [], notes: [upper] },
        { name: "a", path: "a", folders: [], notes: [lower] },
      ],
      notes: [],
    });
  });

  test("folders sort by localeCompare with base sensitivity, so an accent does not sort last", () => {
    const zeta = note("zeta/z.md");
    const eta = note("eta/e.md");
    const eclair = note("éclair/c.md");
    expect(buildNoteTree([zeta, eta, eclair])).toStrictEqual({
      name: "",
      path: "",
      folders: [
        { name: "éclair", path: "éclair", folders: [], notes: [eclair] },
        { name: "eta", path: "eta", folders: [], notes: [eta] },
        { name: "zeta", path: "zeta", folders: [], notes: [zeta] },
      ],
      notes: [],
    });
  });

  test("notes sort by name with the same comparison", () => {
    const zed = note("zed.md");
    const apple = note("apple.md");
    const eclair = note("éclair.md");
    expect(buildNoteTree([zed, apple, eclair])).toStrictEqual({
      name: "",
      path: "",
      folders: [],
      notes: [apple, eclair, zed],
    });
  });

  test("a tie on name is broken by code unit order, so B.md comes before b.md", () => {
    const lower = note("b.md");
    const upper = note("B.md");
    expect(buildNoteTree([lower, upper])).toStrictEqual({
      name: "",
      path: "",
      folders: [],
      notes: [upper, lower],
    });
  });

  test("the notes in the tree are the same objects that were given", () => {
    const a = note("a.md");
    const tree = buildNoteTree([a]);
    expect(tree.notes[0]).toBe(a);
  });
});

describe("findFolder", () => {
  test("the empty path finds the root", () => {
    const tree = buildNoteTree([note("ops/deploy.md")]);
    expect(findFolder(tree, { path: "" })).toStrictEqual(tree);
  });

  test("a nested path finds that folder", () => {
    const c = note("a/b/c.md");
    const tree = buildNoteTree([c]);
    expect(findFolder(tree, { path: "a/b" })).toStrictEqual({
      name: "b",
      path: "a/b",
      folders: [],
      notes: [c],
    });
  });

  test("the path must match case exactly", () => {
    const tree = buildNoteTree([note("A/x.md")]);
    expect(findFolder(tree, { path: "a" })).toStrictEqual(undefined);
  });

  test("a path with no folder gives undefined", () => {
    const tree = buildNoteTree([note("a/x.md")]);
    expect(findFolder(tree, { path: "missing" })).toStrictEqual(undefined);
  });

  test("a note's path is not a folder", () => {
    const tree = buildNoteTree([note("ops/deploy.md")]);
    expect(findFolder(tree, { path: "ops/deploy.md" })).toStrictEqual(undefined);
  });

  test("the folder of a SKILL.md note is not a folder of its own", () => {
    const tree = buildNoteTree([note("skills/foo/SKILL.md")]);
    expect(findFolder(tree, { path: "skills/foo" })).toStrictEqual(undefined);
  });

  test("a trailing slash does not match a folder", () => {
    const tree = buildNoteTree([note("a/x.md")]);
    expect(findFolder(tree, { path: "a/" })).toStrictEqual(undefined);
  });
});

describe("countNotes", () => {
  test("an empty root counts zero", () => {
    expect(countNotes({ name: "", path: "", folders: [], notes: [] })).toStrictEqual(0);
  });

  test("the root counts its own notes and every note below it", () => {
    const tree = buildNoteTree([note("r.md"), note("a/x.md"), note("a/b/y.md"), note("a/b/z.md")]);
    expect(countNotes(tree)).toStrictEqual(4);
  });

  test("a folder counts its notes and the notes of its subfolders", () => {
    const x = note("a/x.md");
    const y = note("a/b/y.md");
    const z = note("a/b/z.md");
    const b: NoteFolder = { name: "b", path: "a/b", folders: [], notes: [y, z] };
    const a: NoteFolder = { name: "a", path: "a", folders: [b], notes: [x] };
    expect(countNotes(a)).toStrictEqual(3);
  });

  test("a subfolder counts only its own notes", () => {
    const y = note("a/b/y.md");
    const z = note("a/b/z.md");
    const b: NoteFolder = { name: "b", path: "a/b", folders: [], notes: [y, z] };
    expect(countNotes(b)).toStrictEqual(2);
  });

  test("a folder with no notes below it counts zero", () => {
    const folder: NoteFolder = {
      name: "a",
      path: "a",
      folders: [{ name: "b", path: "a/b", folders: [], notes: [] }],
      notes: [],
    };
    expect(countNotes(folder)).toStrictEqual(0);
  });
});
