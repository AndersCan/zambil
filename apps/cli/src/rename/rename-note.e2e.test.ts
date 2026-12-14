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
  test("gives an error and writes nothing when the note being renamed is not UTF-8", async () => {
    const draftBytes = Buffer.from(note("A draft plan.", { body: "caf\xe9" }), "latin1");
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
