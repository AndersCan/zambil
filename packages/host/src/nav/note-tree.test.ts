import {
  buildNoteTree,
  compareByName,
  countNotes,
  findFolder,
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

describe("buildNoteTree edges", () => {
  test("does not reorder the input array", () => {
    const zed = note("zed.md");
    const apple = note("apple.md");
    const input = [zed, apple];
    buildNoteTree(input);
    expect(input).toStrictEqual([zed, apple]);
  });

  test("a note path with a folder and a root note share one tree", () => {
    const root = note("r.md");
    const inner = note("a/x.md");
    expect(buildNoteTree([inner, root])).toStrictEqual({
      name: "",
      path: "",
      folders: [{ name: "a", path: "a", folders: [], notes: [inner] }],
      notes: [root],
    });
  });

  test("a SKILL.md under two levels sits in its grandparent folder, with siblings", () => {
    const skill = note("x/y/SKILL.md");
    const other = note("x/y/notes.md");
    expect(buildNoteTree([skill, other])).toStrictEqual({
      name: "",
      path: "",
      folders: [
        {
          name: "x",
          path: "x",
          folders: [{ name: "y", path: "x/y", folders: [], notes: [other] }],
          notes: [skill],
        },
      ],
      notes: [],
    });
  });

  test("a folder named SKILL.md is not treated as a note file", () => {
    const inside = note("SKILL.md/a.md");
    expect(buildNoteTree([inside])).toStrictEqual({
      name: "",
      path: "",
      folders: [{ name: "SKILL.md", path: "SKILL.md", folders: [], notes: [inside] }],
      notes: [],
    });
  });

  test("a shorter folder name that is a prefix sorts first", () => {
    const alpha = note("alpha/x.md");
    const short = note("a/y.md");
    expect(buildNoteTree([alpha, short]).folders.map((folder) => folder.name)).toStrictEqual([
      "a",
      "alpha",
    ]);
  });

  test("a tie on folder name is broken by path, so a folder keeps its place among equal names", () => {
    const upper = note("A/x.md");
    const lower = note("a/y.md");
    const tree = buildNoteTree([lower, upper]);
    expect(tree.folders.map((folder) => folder.path)).toStrictEqual(["A", "a"]);
  });

  test("notes in a folder sort with the same comparison as folders", () => {
    const upper = note("ops/B.md");
    const lower = note("ops/b.md");
    const accent = note("ops/éa.md");
    const tree = buildNoteTree([lower, accent, upper]);
    expect(tree.folders[0]?.notes).toStrictEqual([upper, lower, accent]);
  });

  test("each folder sorts its own children, not only the root", () => {
    const zed = note("ops/zed.md");
    const apple = note("ops/apple.md");
    const tree = buildNoteTree([zed, apple]);
    expect(tree.folders[0]?.notes).toStrictEqual([apple, zed]);
  });

  test("notes with the same name in one folder sort by path, whatever the input order", () => {
    const first = note("a/b/SKILL.md");
    const second = note("a/c/SKILL.md");
    for (const input of [
      [first, second],
      [second, first],
    ]) {
      expect(findFolder(buildNoteTree(input), { path: "a" })?.notes).toStrictEqual([first, second]);
    }
  });

  test("a note name that differs only by case sorts by the name, not the path", () => {
    const folderNote = note("skills/zz/SKILL.md");
    const plain = note("skills/skill.md");
    expect(findFolder(buildNoteTree([folderNote, plain]), { path: "skills" })?.notes).toStrictEqual(
      [folderNote, plain],
    );
  });

  test("a note name that differs only by case sorts by the name in either input order", () => {
    const folderNote = note("skills/zz/SKILL.md");
    const plain = note("skills/skill.md");
    expect(findFolder(buildNoteTree([plain, folderNote]), { path: "skills" })?.notes).toStrictEqual(
      [folderNote, plain],
    );
  });

  test("notes at the same path keep their input order", () => {
    const first = { ...note("a/x.md"), description: "first" };
    const second = { ...note("a/x.md"), description: "second" };
    expect(findFolder(buildNoteTree([first, second]), { path: "a" })?.notes).toStrictEqual([
      first,
      second,
    ]);
  });
});

describe("findFolder edges", () => {
  test("a folder found deep in the tree is the same object as in the tree", () => {
    const tree = buildNoteTree([note("a/b/c.md")]);
    const deep = findFolder(tree, { path: "a/b" });
    expect(deep).toBe(tree.folders[0]?.folders[0]);
  });

  test("a folder whose path is only a prefix of a note's folder does not match", () => {
    const tree = buildNoteTree([note("a/bc/x.md")]);
    expect(findFolder(tree, { path: "a/b" })).toStrictEqual(undefined);
  });
});

describe("countNotes edges", () => {
  test("a folder that holds only subfolders counts their notes", () => {
    const tree = buildNoteTree([note("a/b/x.md"), note("a/c/y.md")]);
    const folder = findFolder(tree, { path: "a" });
    if (folder === undefined) {
      throw new Error("folder a is missing");
    }
    expect(countNotes(folder)).toStrictEqual(2);
  });
});

describe("compareByName", () => {
  test("a name that differs only by case is positive when the left name sorts after", () => {
    const upper = { name: "AB.md", path: "x/AB.md" };
    const lower = { name: "ab.md", path: "x/ab.md" };
    expect(compareByName({ left: lower, right: upper })).toBe(1);
    expect(compareByName({ left: upper, right: lower })).toBe(-1);
  });

  test("the same name is ordered by path either way round", () => {
    const first = { name: "a.md", path: "x/a.md" };
    const second = { name: "a.md", path: "y/a.md" };
    expect(compareByName({ left: first, right: second })).toBe(-1);
    expect(compareByName({ left: second, right: first })).toBe(1);
  });
});

describe("compareByName on equal entries", () => {
  test("the same name and path compare as 0", () => {
    const entry = { name: "a.md", path: "x/a.md" };
    expect(compareByName({ left: entry, right: { ...entry } })).toBe(0);
  });
});
