import { describe, expect, test } from "vite-plus/test";
import { left } from "../either.ts";
import { loadRepo } from "../repo/load-repo.ts";
import { memoryRepoFiles } from "../repo/memory-repo-files.ts";
import { noteProperties } from "./note-properties.ts";

const root = "/repo";
const now = new Date(2026, 11, 15);
const models =
  "---\ndescription: Models.\nvalues: true\n---\n# G\n## workhorse\nhaiku\n## top-tier\nopus\n## bad\none\ntwo\n";
const oldNote = "---\ndescription: Old.\nvalues: true\nexpires: 2020-01-01\n---\n## k\nv\n";

function readNote(name: string, files: Record<string, string>) {
  const allFiles = { "models.md": models, "old.md": oldNote, ...files };
  const loaded = loadRepo(root, { files: memoryRepoFiles(root, allFiles) });
  if (!loaded.ok) throw new Error("the memory repo did not load");
  return noteProperties(loaded.value, { name, now });
}

describe("noteProperties", () => {
  test("replaces each value link with its value and keeps other properties in file order", () => {
    const result = readNote("team", {
      "team.md": [
        "---",
        "description: Team.",
        'model: "[[models#workhorse]]"',
        "size: 3",
        "tags: [a, b]",
        'plain: "see [[models]]"',
        'top: "[[models#top-tier]]"',
        "---",
        "",
      ].join("\n"),
    });
    expect(result).toEqual({
      ok: true,
      value: {
        description: "Team.",
        model: "haiku",
        size: 3,
        tags: ["a", "b"],
        plain: "see [[models]]",
        top: "opus",
      },
    });
  });

  test("gives an empty object for a note without frontmatter", () => {
    expect(readNote("plain", { "plain.md": "# Plain\n\ntext\n" })).toEqual({ ok: true, value: {} });
  });

  test("gives one line per value link that leads nowhere", () => {
    const result = readNote("team", {
      "team.md":
        '---\ndescription: Team.\nmodel: "[[models#nope]]"\nother: "[[models#gone]]"\n---\n',
    });
    expect(result).toEqual({
      ok: false,
      error: [
        'team.md: `model`: [[models#nope]] points to no value: [[models]] has no heading "nope"',
        'team.md: `other`: [[models#gone]] points to no value: [[models]] has no heading "gone"',
      ],
    });
  });

  test("gives the path and the message for broken YAML", () => {
    const result = readNote("team", {
      "team.md": "---\ndescription: [unclosed\n---\n",
    });
    expect(result).toEqual({
      ok: false,
      error: [expect.stringMatching(/^team\.md: the frontmatter is not valid YAML: /)],
    });
  });

  test("gives the expired phrase for an expired note", () => {
    expect(readNote("old", {})).toEqual({
      ok: false,
      error: ["[[[old]] expired on 2020-01-01]"],
    });
  });

  test("gives the reason and the path for a note whose file cannot be read", () => {
    const files = memoryRepoFiles(root, {
      "models.md": models,
      "team.md": "---\ndescription: T.\n---\n",
    });
    const loaded = loadRepo(root, { files });
    if (!loaded.ok) throw new Error("the memory repo did not load");
    // The first read is the one that finds the note's section; the second is the properties' read.
    let reads = 0;
    const unreadable = {
      ...loaded.value,
      files: {
        ...files,
        io: {
          ...files.io,
          readText: (path: string) => {
            reads += 1;
            if (reads === 1) return files.io.readText(path);
            return left(Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" }));
          },
        },
      },
    };
    expect(noteProperties(unreadable, { name: "team", now })).toEqual({
      ok: false,
      error: ["team.md: EACCES: permission denied"],
    });
  });

  test("gives the reason for a name that no note has", () => {
    expect(readNote("nothing", {})).toEqual({
      ok: false,
      error: ['no note has the name "nothing"'],
    });
  });
});
