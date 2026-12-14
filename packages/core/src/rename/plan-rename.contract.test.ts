import { describe, expect, test } from "vite-plus/test";
import type { ConfigurationRepo } from "../repo/configuration-repo.ts";
import { loadRepo } from "../repo/load-repo.ts";
import type { Note } from "../note/note.ts";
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

interface PlanOptions {
  path: string;
  newName: string;
  unreadable?: string[];
}

/** Plans the rename of the note at `path`; the files in `unreadable` cannot be read. */
function plan(files: Record<string, string>, options: PlanOptions) {
  const { repo, readFile } = loadNamed(files);
  const unreadable = options.unreadable ?? [];
  function read(filePath: string) {
    return unreadable.includes(filePath) ? undefined : readFile(filePath);
  }
  return planRename(noteAt(repo, { path: options.path }), {
    repo,
    newName: options.newName,
    read,
  });
}

const keepInvalid = "---\nexpires: 2026-11-28\nwhen-expired: '[[old]]'\n---\nKeep.\n";
const invalidMessage =
  "The rename would make keep.md invalid: the frontmatter is not valid YAML: bad indentation of a mapping entry (2:21); the note has `expires`, but its frontmatter does not parse, so it counts as expired.";

describe("planRename", () => {
  describe("step 1: checkRenameName gives the paths and the refusal", () => {
    test("a rename that checkRenameName allows gives the note's path and the new path", () => {
      const result = plan({ "old.md": "Old steps.\n" }, { path: "old.md", newName: "new" });
      expect(result).toStrictEqual({
        ok: true,
        value: { from: "old.md", to: "new.md", text: "Old steps.\n", rewrites: [] },
      });
    });

    test("a name another note uses is refused with checkRenameName's message", () => {
      const files = { "old.md": "Old.\n", "other.md": "Other.\n" };
      const result = plan(files, { path: "old.md", newName: "other" });
      expect(result).toStrictEqual({
        ok: false,
        error: 'The name "other" is already used by other.md.',
      });
    });
  });

  describe("step 2: every note is read, and the first unreadable one is refused", () => {
    test("a note that cannot be read is refused by its path", () => {
      const files = { "a.md": "A.\n", "b.md": "B.\n", "old.md": "Old.\n" };
      const result = plan(files, { path: "old.md", newName: "new", unreadable: ["b.md"] });
      expect(result).toStrictEqual({ ok: false, error: "zambil cannot read b.md." });
    });

    test("when two notes cannot be read, the first in the repo's order is refused", () => {
      const files = { "a.md": "A.\n", "b.md": "B.\n", "old.md": "Old.\n" };
      const unreadable = ["b.md", "a.md"];
      const result = plan(files, { path: "old.md", newName: "new", unreadable });
      expect(result).toStrictEqual({ ok: false, error: "zambil cannot read a.md." });
    });
  });

  describe("step 3: links to the note are rewritten", () => {
    test("the renamed note's own links are rewritten into its text, and it is not a rewrite", () => {
      const result = plan({ "old.md": "Self: [[old]].\n" }, { path: "old.md", newName: "new" });
      expect(result).toStrictEqual({
        ok: true,
        value: { from: "old.md", to: "new.md", text: "Self: [[new]].\n", rewrites: [] },
      });
    });

    test("the renamed note's text is kept when unchanged, and unchanged notes are not rewrites", () => {
      const files = {
        "a.md": "See [[old]].\n",
        "b.md": "Nothing here.\n",
        "c.md": "Also [[Old|x]].\n",
        "old.md": "Old body.\n",
      };
      const result = plan(files, { path: "old.md", newName: "new" });
      expect(result).toStrictEqual({
        ok: true,
        value: {
          from: "old.md",
          to: "new.md",
          text: "Old body.\n",
          rewrites: [
            { path: "a.md", before: "See [[old]].\n", after: "See [[new]].\n" },
            { path: "c.md", before: "Also [[Old|x]].\n", after: "Also [[new|x]].\n" },
          ],
        },
      });
    });

    test("a Markdown link to the old note is rewritten to the new file name", () => {
      const files = {
        "ops/old.md": "Old steps.\n",
        "ops/guide.md": "Read [steps](ops/old.md).\n",
      };
      const result = plan(files, { path: "ops/old.md", newName: "new" });
      expect(result).toStrictEqual({
        ok: true,
        value: {
          from: "ops/old.md",
          to: "ops/new.md",
          text: "Old steps.\n",
          rewrites: [
            {
              path: "ops/guide.md",
              before: "Read [steps](ops/old.md).\n",
              after: "Read [steps](ops/new.md).\n",
            },
          ],
        },
      });
    });
  });

  describe("step 4: a new text that parseNote reads with a new error is refused", () => {
    test("a rewrite that breaks the frontmatter is refused with the new errors joined", () => {
      const files = { "old.md": "Old steps.\n", "keep.md": keepInvalid };
      const result = plan(files, { path: "old.md", newName: "it's" });
      expect(result).toStrictEqual({ ok: false, error: invalidMessage });
    });
  });

  describe("step 5: a when-expired that names the old note without a link is refused", () => {
    test("a plain when-expired name of the old note is refused", () => {
      const files = {
        "old.md": "Old steps.\n",
        "keep.md": "---\nexpires: 2026-11-28\nwhen-expired: old\n---\nKeep.\n",
      };
      const result = plan(files, { path: "old.md", newName: "fresh" });
      expect(result).toStrictEqual({
        ok: false,
        error: 'keep.md names "old" in when-expired without [[ ]]. Write it as "[[old]]" first.',
      });
    });

    test("a when-expired link to the old note is rewritten, not refused", () => {
      const files = {
        "old.md": "Old steps.\n",
        "keep.md": "---\nexpires: 2026-11-28\nwhen-expired: '[[old]]'\n---\nKeep.\n",
      };
      const result = plan(files, { path: "old.md", newName: "fresh" });
      expect(result).toStrictEqual({
        ok: true,
        value: {
          from: "old.md",
          to: "fresh.md",
          text: "Old steps.\n",
          rewrites: [
            {
              path: "keep.md",
              before: "---\nexpires: 2026-11-28\nwhen-expired: '[[old]]'\n---\nKeep.\n",
              after: "---\nexpires: 2026-11-28\nwhen-expired: '[[fresh]]'\n---\nKeep.\n",
            },
          ],
        },
      });
    });
  });

  describe("the steps run in order", () => {
    test("checkRenameName runs before any note is read", () => {
      const files = { "old.md": "Old.\n", "other.md": "Other.\n" };
      const unreadable = ["old.md", "other.md"];
      const result = plan(files, { path: "old.md", newName: "other", unreadable });
      expect(result).toStrictEqual({
        ok: false,
        error: 'The name "other" is already used by other.md.',
      });
    });

    test("every note is read before any new text is checked", () => {
      const files = { "keep.md": keepInvalid, "old.md": "Old steps.\n", "zz.md": "Z.\n" };
      const result = plan(files, { path: "old.md", newName: "it's", unreadable: ["zz.md"] });
      expect(result).toStrictEqual({ ok: false, error: "zambil cannot read zz.md." });
    });

    test("the new-text check runs before the when-expired check", () => {
      const files = {
        "keep.md": keepInvalid,
        "old.md": "Old steps.\n",
        "plain.md": "---\nexpires: 2026-11-28\nwhen-expired: old\n---\nPlain.\n",
      };
      const result = plan(files, { path: "old.md", newName: "it's" });
      expect(result).toStrictEqual({ ok: false, error: invalidMessage });
    });
  });
});
