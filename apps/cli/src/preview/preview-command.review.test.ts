/**
 * Checks of `zambil preview` error lines on a memory notes repo: the missing working folder and the repo that cannot be opened.
 */
import { describe, expect, test } from "vite-plus/test";
import { runPreviewCommand } from "./preview-command.ts";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";

const BODY = "Deploy with the blue script.";

/** The folders that exist in this test: only the working folder. Nothing is read from the disk. */
const folders = new Set(["/work"]);

/** A memory notes repo at /repo with one note `deploy.md`, and a working folder in the fake folder set. */
function scenario(workingFolder = "/work") {
  return {
    repo: "/repo",
    environment: {
      home: "/home/ada",
      workingFolder,
      cacheHome: "/cache",
      configHome: "/config",
    },
    files: memoryRepoFiles("/repo", {
      "deploy.md": `---\ndescription: How to deploy.\n---\n\n${BODY}\n`,
    }),
  };
}

interface RunOptions {
  workingFolder?: string;
}

async function run(args: string[], options: RunOptions = {}) {
  const setup = scenario(options.workingFolder);
  let stdout = "";
  let stderr = "";
  await runPreviewCommand({
    args: args.map((arg) => arg.replace("$REPO", setup.repo)),
    config: { environment: setup.environment },
    input: { readAll: () => Promise.resolve("") },
    output: {
      write: (text) => void (stdout += text),
      error: (text) => void (stderr += text),
    },
    now: new Date("2026-12-09T12:00:00Z"),
    files: setup.files,
    isFolder: (folder) => folders.has(folder),
  });
  return { stdout, stderr };
}

describe("preview repro", () => {
  test("a missing --cwd folder names the folder", async () => {
    const result = await run(["--repo", "$REPO", "--cwd", "nope", "fix"], {
      workingFolder: "/repo/work",
    });
    expect(result).toEqual({
      stdout: "",
      stderr:
        "zambil preview: /repo/work/nope is not a folder.\nUsage: zambil preview [--repo <path>] [--cwd <folder>] [--] <prompt>...\n",
    });
  });
  test("a repo that cannot be opened is a zambil preview line", async () => {
    const result = await run(["--repo", "/does/not/exist", "fix"]);
    expect(result).toEqual({
      stdout: "",
      stderr:
        'zambil preview: The configuration repo /does/not/exist does not exist.\nThe path comes from --repo "/does/not/exist". Fix the path, or create the folder.\n',
    });
  });
});
