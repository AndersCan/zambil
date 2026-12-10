import { describe, expect, test } from "vite-plus/test";
import { dirname, join } from "node:path";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { loadRepo } from "@zambil/core/load-repo";
import { readFileSync } from "node:fs";
import { renameNote } from "./rename-note.ts";
import { repoFiles } from "@zambil/core/repo-files";
import { tmpdir } from "node:os";

const scratch = join(tmpdir(), "zambil-test");

async function writeRepo(files: Record<string, string>): Promise<string> {
  await mkdir(scratch, { recursive: true });
  const root = await mkdtemp(join(scratch, "repo-"));
  const writes = Object.entries(files).map(async ([path, text]) => {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), text);
  });
  await Promise.all(writes);
  return root;
}

interface NoteOptions {
  body: string;
}

function note(description: string, options: NoteOptions): string {
  return `---\ndescription: ${description}\n---\n\n${options.body}\n`;
}

interface RenameInOptions {
  name: string;
  newName: string;
}

function renameIn(root: string, options: RenameInOptions) {
  const repo = loadRepo(root);
  if (!repo.ok) throw new Error("the test repo does not load");
  return renameNote(repo.value, {
    name: options.name,
    newName: options.newName,
    read: (path) => {
      try {
        return readFileSync(join(root, path), "utf8");
      } catch {
        return undefined;
      }
    },
    isUtf8: (path) => {
      try {
        new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(join(root, path)));
        return true;
      } catch {
        return false;
      }
    },
    files: repoFiles(root),
  });
}

describe("renameNote", () => {
  test("renames the note and rewrites a link to it in another note", async () => {
    const root = await writeRepo({
      "notes/draft-plan.md": note("A draft plan.", { body: "# Draft" }),
      "notes/roadmap.md": note("The roadmap.", { body: "Next: [[draft-plan]]." }),
    });
    const result = renameIn(root, { name: "draft-plan", newName: "plan" });
    expect({
      result,
      roadmap: await readFile(join(root, "notes/roadmap.md"), "utf8"),
      oldExists: await readFile(join(root, "notes/draft-plan.md"), "utf8").then(
        () => true,
        () => false,
      ),
      newText: await readFile(join(root, "notes/plan.md"), "utf8"),
    }).toStrictEqual({
      result: { ok: true, value: { to: "notes/plan.md", updatedNotes: 1 } },
      roadmap: note("The roadmap.", { body: "Next: [[plan]]." }),
      oldExists: false,
      newText: note("A draft plan.", { body: "# Draft" }),
    });
  });

  test("counts the renamed note when its own link to itself is rewritten", async () => {
    const root = await writeRepo({
      "notes/draft.md": note("A draft.", { body: "I am [[draft]]" }),
    });
    const result = renameIn(root, { name: "draft", newName: "plan" });
    expect({
      result,
      text: await readFile(join(root, "notes/plan.md"), "utf8"),
    }).toStrictEqual({
      result: { ok: true, value: { to: "notes/plan.md", updatedNotes: 1 } },
      text: note("A draft.", { body: "I am [[plan]]" }),
    });
  });

  test("does not count a note whose text did not change", async () => {
    const root = await writeRepo({
      "notes/draft.md": note("A draft.", { body: "# Draft" }),
      "notes/roadmap.md": note("The roadmap.", { body: "Hello." }),
    });
    const result = renameIn(root, { name: "draft", newName: "plan" });
    expect(result).toStrictEqual({ ok: true, value: { to: "notes/plan.md", updatedNotes: 0 } });
  });

  test("gives an error and writes nothing for an unknown note", async () => {
    const root = await writeRepo({ "notes/roadmap.md": note("The roadmap.", { body: "Hello." }) });
    const result = renameIn(root, { name: "missing", newName: "plan" });
    expect({ result, text: await readFile(join(root, "notes/roadmap.md"), "utf8") }).toStrictEqual({
      result: { ok: false, error: 'No note is named "missing".' },
      text: note("The roadmap.", { body: "Hello." }),
    });
  });

  test("gives an error and keeps both notes when the new name is taken", async () => {
    const root = await writeRepo({
      "notes/draft-plan.md": note("A draft plan.", { body: "# Draft" }),
      "notes/roadmap.md": note("The roadmap.", { body: "Next: [[draft-plan]]." }),
    });
    const result = renameIn(root, { name: "draft-plan", newName: "roadmap" });
    expect({
      ok: result.ok,
      draft: await readFile(join(root, "notes/draft-plan.md"), "utf8"),
      roadmap: await readFile(join(root, "notes/roadmap.md"), "utf8"),
    }).toStrictEqual({
      ok: false,
      draft: note("A draft plan.", { body: "# Draft" }),
      roadmap: note("The roadmap.", { body: "Next: [[draft-plan]]." }),
    });
  });

  test("gives an error and writes nothing when the name is used by more than one note", async () => {
    const root = await writeRepo({
      "notes/draft-plan.md": note("A draft plan.", { body: "# Draft" }),
      "archive/draft-plan.md": note("An old draft plan.", { body: "# Old" }),
      "notes/roadmap.md": note("The roadmap.", { body: "Next: [[draft-plan]]." }),
    });
    const result = renameIn(root, { name: "draft-plan", newName: "plan" });
    expect({
      ok: result.ok,
      error: result.ok ? "" : result.error,
      draft: await readFile(join(root, "notes/draft-plan.md"), "utf8"),
      old: await readFile(join(root, "archive/draft-plan.md"), "utf8"),
      roadmap: await readFile(join(root, "notes/roadmap.md"), "utf8"),
      newExists: await readFile(join(root, "notes/plan.md"), "utf8").then(
        () => true,
        () => false,
      ),
    }).toStrictEqual({
      ok: false,
      error: expect.stringContaining('The name "draft-plan" is used by more than one note:'),
      draft: note("A draft plan.", { body: "# Draft" }),
      old: note("An old draft plan.", { body: "# Old" }),
      roadmap: note("The roadmap.", { body: "Next: [[draft-plan]]." }),
      newExists: false,
    });
  });

  test("gives an error and writes nothing for an invalid new name", async () => {
    const root = await writeRepo({
      "notes/draft-plan.md": note("A draft plan.", { body: "# Draft" }),
    });
    const result = renameIn(root, { name: "draft-plan", newName: "bad/name" });
    expect({
      ok: result.ok,
      draft: await readFile(join(root, "notes/draft-plan.md"), "utf8"),
    }).toStrictEqual({ ok: false, draft: note("A draft plan.", { body: "# Draft" }) });
  });

  test("gives an error and writes nothing when the note being renamed is not UTF-8", async () => {
    const draftBytes = Buffer.from(`${note("A draft plan.", { body: "caf\xe9" })}`, "latin1");
    const root = await writeRepo({
      "notes/draft-plan.md": "placeholder",
      "notes/roadmap.md": note("The roadmap.", { body: "Next: [[draft-plan]]." }),
    });
    await writeFile(join(root, "notes/draft-plan.md"), draftBytes);
    const result = renameIn(root, { name: "draft-plan", newName: "plan" });
    expect({
      ok: result.ok,
      error: result.ok ? "" : result.error,
      draft: (await readFile(join(root, "notes/draft-plan.md"))).toString("hex"),
      roadmap: await readFile(join(root, "notes/roadmap.md"), "utf8"),
      newExists: await readFile(join(root, "notes/plan.md"), "utf8").then(
        () => true,
        () => false,
      ),
    }).toStrictEqual({
      ok: false,
      error: "notes/draft-plan.md is not valid UTF-8, so zambil cannot rewrite it.",
      draft: draftBytes.toString("hex"),
      roadmap: note("The roadmap.", { body: "Next: [[draft-plan]]." }),
      newExists: false,
    });
  });
});
