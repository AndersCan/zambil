import { describe, expect, test } from "vite-plus/test";
import { renameCommand } from "./rename-command.ts";
import type { RepoFiles } from "@zambil/core/repo-file-access";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";

async function run(args: string[], files: RepoFiles) {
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
  const code = await renameCommand.run({
    args,
    config: { environment: { home: "/home/ada", workingFolder: "/" } },
    input,
    output,
    now: new Date(2026, 11, 9),
    files,
  });
  return { code, ...printed };
}

function note(body: string): string {
  return `---\ndescription: A note.\n---\n\n${body}\n`;
}

describe("zambil rename", () => {
  const root = "/repo";

  test("exits 1 and prints the reason on stderr for an unknown note", async () => {
    const files = memoryRepoFiles(root, { "notes/roadmap.md": note("Hello.") });
    const result = await run(["missing", "plan", "--repo", root], files);
    expect({ code: result.code, stdout: result.stdout, stderr: result.stderr }).toStrictEqual({
      code: 1,
      stdout: "",
      stderr: 'No note is named "missing".\n',
    });
  });

  test("exits 1 when the new name is invalid", async () => {
    const files = memoryRepoFiles(root, { "notes/draft-plan.md": note("# Draft") });
    const result = await run(["draft-plan", "bad/name", "--repo", root], files);
    expect({ code: result.code, stdout: result.stdout }).toStrictEqual({ code: 1, stdout: "" });
    expect(result.stderr).not.toBe("");
  });

  test("exits 2 with usage when the argument count is wrong", async () => {
    const files = memoryRepoFiles(root, { "notes/draft-plan.md": note("# Draft") });
    const result = await run(["draft-plan", "--repo", root], files);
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
    const files = memoryRepoFiles(root, { "notes/draft-plan.md": note("# Draft") });
    const result = await run(["draft-plan", "plan", "extra", "--repo", root], files);
    expect({
      code: result.code,
      stdout: result.stdout,
      usage: result.stderr.includes(renameCommand.usage),
    }).toStrictEqual({ code: 2, stdout: "", usage: true });
  });

  test("exits 2 with usage for an unknown option", async () => {
    const files = memoryRepoFiles(root, { "notes/draft-plan.md": note("# Draft") });
    const result = await run(["draft-plan", "plan", "--bogus", "--repo", root], files);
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

  test("exits 2 when there is no repo", async () => {
    const files = memoryRepoFiles(root, { "notes/draft-plan.md": note("# Draft") });
    const result = await run(["draft-plan", "plan"], files);
    expect({ code: result.code, stdout: result.stdout }).toStrictEqual({ code: 2, stdout: "" });
  });
});
