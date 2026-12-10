import { describe, expect, test } from "vite-plus/test";
import { dirname, join } from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import type { CliConfig } from "../config.ts";
import { renameCommand } from "./rename-command.ts";
import { tmpdir } from "node:os";
import { writeTestSearchFiles } from "@zambil/embed/write-test-search-files";

const scratch = join(tmpdir(), "zambil-test");

async function writeRepo(files: Record<string, string>): Promise<string> {
  await mkdir(scratch, { recursive: true });
  const root = await mkdtemp(join(scratch, "cmd-repo-"));
  const writes = Object.entries(files).map(async ([path, text]) => {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), text);
  });
  await Promise.all(writes);
  return root;
}

async function freshFolder(): Promise<string> {
  await mkdir(scratch, { recursive: true });
  return mkdtemp(join(scratch, "home-"));
}

async function run(args: string[], config?: CliConfig) {
  const printed = { stdout: "", stderr: "" };
  const output = {
    write: (text: string) => {
      printed.stdout += text;
    },
    error: (text: string) => {
      printed.stderr += text;
    },
  };
  const input = { readAll: () => Promise.resolve("") };
  const cliConfig = config ?? {
    environment: { home: await freshFolder(), workingFolder: await freshFolder() },
  };
  const code = await renameCommand.run({
    args,
    config: cliConfig,
    input,
    output,
    now: new Date(2026, 11, 9),
  });
  return { code, ...printed };
}

function note(body: string): string {
  return `---\ndescription: A note.\n---\n\n${body}\n`;
}

describe("zambil rename", () => {
  test("exits 0 and prints the summary line when the rename works", async () => {
    const root = await writeRepo({
      "notes/draft-plan.md": note("# Draft"),
      "notes/roadmap.md": note("Next: [[draft-plan]]."),
    });
    const result = await run(["draft-plan", "plan", "--repo", root]);
    expect({
      code: result.code,
      stderr: result.stderr,
      stdout: result.stdout.split("\n")[0],
      roadmap: await readFile(join(root, "notes/roadmap.md"), "utf8"),
    }).toStrictEqual({
      code: 0,
      stderr: "",
      stdout: "Renamed draft-plan to plan. Updated links in 1 note.",
      roadmap: note("Next: [[plan]]."),
    });
  });

  test("uses the singular 'note' when one note is updated, and 'notes' otherwise", async () => {
    const root = await writeRepo({
      "notes/draft-plan.md": note("# Draft"),
      "notes/a.md": note("[[draft-plan]]"),
      "notes/b.md": note("[[draft-plan]]"),
    });
    const result = await run(["draft-plan", "plan", "--repo", root]);
    expect(result.stdout.split("\n")[0]).toBe(
      "Renamed draft-plan to plan. Updated links in 2 notes.",
    );
  });

  test("prints the index hint when the index does not cover the new name", async () => {
    const root = await writeRepo({
      "notes/draft-plan.md": note("# Draft"),
      "notes/roadmap.md": note("Next: [[draft-plan]]."),
    });
    const result = await run(["draft-plan", "plan", "--repo", root]);
    expect({ code: result.code, lines: result.stdout.split("\n") }).toStrictEqual({
      code: 0,
      lines: [
        "Renamed draft-plan to plan. Updated links in 1 note.",
        expect.stringMatching(/^Run `.+` to update the search index\.$/),
        "",
      ],
    });
  });

  test("prints no index hint when the index already holds the new name", async () => {
    const root = await writeRepo({
      "notes/draft-plan.md": note("# Draft"),
      "notes/roadmap.md": note("Next: [[draft-plan]]."),
    });
    const environment = { home: await freshFolder(), workingFolder: await freshFolder() };
    const written = await writeTestSearchFiles(environment, {
      root,
      texts: ["plan", "roadmap", "A note."],
    });
    const result = await run(["draft-plan", "plan", "--repo", root], { environment });
    expect({ written: written.ok, code: result.code, stdout: result.stdout }).toStrictEqual({
      written: true,
      code: 0,
      stdout: "Renamed draft-plan to plan. Updated links in 1 note.\n",
    });
  });

  test("exits 1 and prints the reason on stderr for an unknown note", async () => {
    const root = await writeRepo({ "notes/roadmap.md": note("Hello.") });
    const result = await run(["missing", "plan", "--repo", root]);
    expect({ code: result.code, stdout: result.stdout, stderr: result.stderr }).toStrictEqual({
      code: 1,
      stdout: "",
      stderr: 'No note is named "missing".\n',
    });
  });

  test("exits 1 when the new name is invalid", async () => {
    const root = await writeRepo({ "notes/draft-plan.md": note("# Draft") });
    const result = await run(["draft-plan", "bad/name", "--repo", root]);
    expect({ code: result.code, stdout: result.stdout }).toStrictEqual({ code: 1, stdout: "" });
    expect(result.stderr).not.toBe("");
  });

  test("exits 2 with usage when the argument count is wrong", async () => {
    const root = await writeRepo({ "notes/draft-plan.md": note("# Draft") });
    const result = await run(["draft-plan", "--repo", root]);
    expect({
      code: result.code,
      stdout: result.stdout,
      usage: result.stderr.includes(renameCommand.usage),
    }).toStrictEqual({
      code: 2,
      stdout: "",
      usage: true,
    });
  });

  test("exits 2 with usage when there are three names", async () => {
    const root = await writeRepo({ "notes/draft-plan.md": note("# Draft") });
    const result = await run(["draft-plan", "plan", "extra", "--repo", root]);
    expect({
      code: result.code,
      stdout: result.stdout,
      usage: result.stderr.includes(renameCommand.usage),
    }).toStrictEqual({ code: 2, stdout: "", usage: true });
  });

  test("exits 2 with usage for an unknown option", async () => {
    const root = await writeRepo({ "notes/draft-plan.md": note("# Draft") });
    const result = await run(["draft-plan", "plan", "--bogus", "--repo", root]);
    expect({
      code: result.code,
      stdout: result.stdout,
      usage: result.stderr.includes(renameCommand.usage),
    }).toStrictEqual({
      code: 2,
      stdout: "",
      usage: true,
    });
  });

  test("refuses the rename and keeps every file's bytes when a linking note is not UTF-8", async () => {
    const root = await writeRepo({
      "notes/draft.md": note("# Draft"),
    });
    const refBytes = Buffer.from(`${note("See [[draft]].")}caf\xe9\n`, "latin1");
    await writeFile(join(root, "notes/ref.md"), refBytes);
    const draftBefore = await readFile(join(root, "notes/draft.md"));
    const result = await run(["draft", "plan", "--repo", root]);
    function readHexOrUndefined(path: string): string | undefined {
      const absolutePath = join(root, path);
      if (!existsSync(absolutePath)) return undefined;
      return readFileSync(absolutePath).toString("hex");
    }
    expect({
      code: result.code,
      stdout: result.stdout,
      stderr: result.stderr,
      draft: readHexOrUndefined("notes/draft.md"),
      plan: readHexOrUndefined("notes/plan.md"),
      ref: readHexOrUndefined("notes/ref.md"),
    }).toStrictEqual({
      code: 1,
      stdout: "",
      stderr: "notes/ref.md is not valid UTF-8, so zambil cannot rewrite it.\n",
      draft: draftBefore.toString("hex"),
      plan: undefined,
      ref: refBytes.toString("hex"),
    });
  });

  test("renames and leaves the bytes of a non-linking note that is not UTF-8 as they were", async () => {
    const root = await writeRepo({
      "notes/draft.md": note("# Draft"),
    });
    const legacyBytes = Buffer.from(`${note("No link here.")}caf\xe9\n`, "latin1");
    await writeFile(join(root, "notes/legacy.md"), legacyBytes);
    const result = await run(["draft", "plan", "--repo", root]);
    expect({
      code: result.code,
      stderr: result.stderr,
      legacy: readFileSync(join(root, "notes/legacy.md")).toString("hex"),
      planExists: existsSync(join(root, "notes/plan.md")),
    }).toStrictEqual({
      code: 0,
      stderr: "",
      legacy: legacyBytes.toString("hex"),
      planExists: true,
    });
  });

  test("exits 2 when there is no repo", async () => {
    const home = await freshFolder();
    const result = await run(["draft-plan", "plan"], {
      environment: { home, workingFolder: home, configHome: home },
    });
    expect({ code: result.code, stdout: result.stdout }).toStrictEqual({ code: 2, stdout: "" });
  });
});
