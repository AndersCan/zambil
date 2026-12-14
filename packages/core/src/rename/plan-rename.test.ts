import { describe, expect, test } from "vite-plus/test";
import type { ConfigurationRepo } from "../repo/configuration-repo.ts";
import { loadRepo } from "../repo/load-repo.ts";
import type { Note } from "../note/note.ts";
import { parseNote } from "../note/parse-note.ts";
import { planRename } from "./plan-rename.ts";
import { memoryRepoFiles } from "../repo/memory-repo-files.ts";

const root = "/repo";

/** Loads the files in memory. Returns the repo and a reader of the same files by repo-relative path. */
function loadNamed(files: Record<string, string>): {
  repo: ConfigurationRepo;
  readFile: (path: string) => string | undefined;
} {
  const memory = memoryRepoFiles(root, files);
  const loaded = loadRepo(root, { files: memory });
  if (!loaded.ok) throw new Error(loaded.error.message);
  return {
    repo: loaded.value,
    readFile(path) {
      const text = memory.io.readText(`${root}/${path}`);
      return text.ok ? text.value : undefined;
    },
  };
}

interface NoteAtOptions {
  path: string;
}

function noteAt(repo: ConfigurationRepo, options: NoteAtOptions): Note {
  const note = repo.notes.find((candidate) => candidate.path === options.path);
  if (note === undefined) throw new Error(`no note at ${options.path}`);
  return note;
}

interface PlanAtOptions {
  path: string;
  newName: string;
  unreadable?: string[];
}

function planAt(files: Record<string, string>, options: PlanAtOptions) {
  const { repo, readFile } = loadNamed(files);
  const unreadable = options.unreadable ?? [];
  return planRename(noteAt(repo, { path: options.path }), {
    repo,
    newName: options.newName,
    read: (filePath) => (unreadable.includes(filePath) ? undefined : readFile(filePath)),
  });
}

describe("planRename unit", () => {
  test("a skill is refused with the skill message", () => {
    const files = { "tools/SKILL.md": "---\ndescription: Tool.\n---\nUse it.\n" };
    const result = planAt(files, { path: "tools/SKILL.md", newName: "other" });
    expect(result).toStrictEqual({
      ok: false,
      error:
        "tools/SKILL.md is a skill, and a skill takes the name of its folder. Rename the folder instead.",
    });
  });

  test("the renamed note's own text is read, and an unreadable one is refused by its path", () => {
    const result = planAt(
      { "old.md": "Old.\n" },
      { path: "old.md", newName: "new", unreadable: ["old.md"] },
    );
    expect(result).toStrictEqual({ ok: false, error: "zambil cannot read old.md." });
  });

  test("a note already invalid before the rename does not block a rewrite of its links", () => {
    const broken = "---\nname: [\n---\nSee [[old]].\n";
    const files = { "old.md": "Old.\n", "broken.md": broken };
    const result = planAt(files, { path: "old.md", newName: "new" });
    expect(result).toStrictEqual({
      ok: true,
      value: {
        from: "old.md",
        to: "new.md",
        text: "Old.\n",
        rewrites: [
          { path: "broken.md", before: broken, after: "---\nname: [\n---\nSee [[new]].\n" },
        ],
      },
    });
  });

  test("a rename in one folder rewrites a link in another folder by name, keeping the folder", () => {
    const files = {
      "ops/old.md": "Old steps.\n",
      "team/guide.md": "Read [[ops/old|the steps]].\n",
    };
    const result = planAt(files, { path: "ops/old.md", newName: "new" });
    expect(result).toStrictEqual({
      ok: true,
      value: {
        from: "ops/old.md",
        to: "ops/new.md",
        text: "Old steps.\n",
        rewrites: [
          {
            path: "team/guide.md",
            before: "Read [[ops/old|the steps]].\n",
            after: "Read [[ops/new|the steps]].\n",
          },
        ],
      },
    });
  });

  test("a Markdown link to the renamed note is rewritten in another note", () => {
    const files = { "notes/old.md": "Old.\n", "notes/ref.md": "see [md](old.md)\n" };
    const result = planAt(files, { path: "notes/old.md", newName: "new" });
    expect(result).toStrictEqual({
      ok: true,
      value: {
        from: "notes/old.md",
        to: "notes/new.md",
        text: "Old.\n",
        rewrites: [
          { path: "notes/ref.md", before: "see [md](old.md)\n", after: "see [md](new.md)\n" },
        ],
      },
    });
  });

  test("a plain when-expired name is refused by its key, so a case change still counts", () => {
    const files = {
      "old.md": "Old steps.\n",
      "keep.md": "---\nexpires: 2026-11-28\nwhen-expired: OLD\n---\nKeep.\n",
    };
    const result = planAt(files, { path: "old.md", newName: "fresh" });
    expect(result).toStrictEqual({
      ok: false,
      error: 'keep.md names "old" in when-expired without [[ ]]. Write it as "[[old]]" first.',
    });
  });

  test("a rewrite that breaks the name of another skill is refused as a skill error", () => {
    const files = {
      "tools/SKILL.md": "---\ndescription: Tool.\nname: '[[old]]'\n---\nUse it.\n",
      "old.md": "Old.\n",
    };
    const result = planAt(files, { path: "old.md", newName: "new" });
    expect(result).toStrictEqual({
      ok: false,
      error:
        'The rename would make tools/SKILL.md invalid: `name` is "[[new]]", but a skill takes its folder name: "tools".',
    });
  });

  test("a renamed note whose own when-expired is a plain old name is refused under its new path", () => {
    const files = {
      "old.md": "---\nexpires: 2026-11-28\nwhen-expired: old\n---\nOld.\n",
    };
    const result = planAt(files, { path: "old.md", newName: "fresh" });
    expect(result).toStrictEqual({
      ok: false,
      error: 'fresh.md names "old" in when-expired without [[ ]]. Write it as "[[old]]" first.',
    });
  });

  test("an agent error that was already there before the rename does not block it", () => {
    const text = "---\nname: other\nagent: true\ndescription: Old.\n---\nDo it.\n";
    const result = planAt({ "agents/old.md": text }, { path: "agents/old.md", newName: "new" });
    expect(result).toStrictEqual({
      ok: true,
      value: { from: "agents/old.md", to: "agents/new.md", text, rewrites: [] },
    });
  });

  test("a rename that leaves an agent's `name` naming the old file is refused, not planned", () => {
    const files: Record<string, string> = {
      "agents/reviewer.md":
        "---\nname: reviewer\nagent: true\ndescription: Reviews a change.\n---\nReview it.\n",
    };
    const { repo } = loadNamed(files);
    const note = repo.notes.find((candidate) => candidate.path === "agents/reviewer.md");
    if (note === undefined) throw new Error("no note");
    // Valid before the rename.
    const beforeErrors = parseNote(files["agents/reviewer.md"] ?? "", {
      file: { path: "agents/reviewer.md", name: "reviewer", kind: "note" },
    }).problems.filter((problem) => problem.severity === "error");
    expect(beforeErrors).toStrictEqual([]);

    const planned = planRename(note, {
      repo,
      newName: "critic",
      read: (path) => files[path],
    });
    // What the rename would write is an invalid note, when it is planned at all.
    const afterErrors = planned.ok
      ? parseNote(planned.value.text, {
          file: { path: planned.value.to, name: "critic", kind: "note" },
        }).problems.filter((problem) => problem.severity === "error")
      : [];
    expect(afterErrors).toStrictEqual([]);
    expect(planned.ok).toBe(false);
  });
});

describe("planRename keeps an existing error that the rename does not change", () => {
  test("a note whose invalid expires quotes its own old name is renamed", () => {
    const result = planAt(
      { "old.md": "---\nexpires: old\n---\nBody.\n" },
      { path: "old.md", newName: "new" },
    );
    expect(result.ok).toBe(true);
  });

  test("a rename to a name with replacement patterns keeps an unchanged error", () => {
    const results = ["a$&b", "a$'b"].map((newName) =>
      planAt(
        { "old.md": "---\nagent: true\nname: other\ndescription: d\n---\nBody.\n" },
        { path: "old.md", newName },
      ),
    );
    for (const result of results) expect(result.ok).toBe(true);
  });
});
