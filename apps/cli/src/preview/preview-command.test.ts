import { describe, expect, test } from "vite-plus/test";
import { previewCommand, runPreviewCommand } from "./preview-command.ts";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";
import type { ProjectPlaceFiles } from "@zambil/core/project-place";

const USAGE_LINE = "Usage: zambil preview [--repo <path>] [--cwd <folder>] [--] <prompt>...";
const TOOK = /\nTook \d+ ms, \d+ ms of it to find similar notes\.\n$/;

/** The folders that exist in this test: the working folder and one folder under it. Nothing is read from the disk. */
const folders = new Set(["/work", "/work/app"]);

/** A memory notes repo at /repo with one note, and a working folder that exists in the fake folder set. */
function createScenario(workingFolder = "/work") {
  return {
    repo: "/repo",
    workingFolder,
    environment: {
      home: "/home/ada",
      workingFolder,
      cacheHome: "/cache",
      configHome: "/config",
    },
    files: memoryRepoFiles("/repo", {
      "deploy.md": "---\ndescription: How to deploy.\n---\n\nDeploy.\n",
    }),
  };
}

type Scenario = ReturnType<typeof createScenario>;

interface RunOptions {
  args: string[];
  placeFiles?: ProjectPlaceFiles;
}

async function run(scenario: Scenario, options: RunOptions) {
  let stdout = "";
  let stderr = "";
  const code = await runPreviewCommand({
    args: options.args,
    config: { environment: scenario.environment },
    input: { readAll: () => Promise.resolve("") },
    output: {
      write: (text) => {
        stdout += text;
      },
      error: (text) => {
        stderr += text;
      },
    },
    now: new Date("2026-12-09T12:00:00Z"),
    files: scenario.files,
    isFolder: (folder) => folders.has(folder),
    placeFiles: options.placeFiles,
  });
  return { code, stdout, stderr };
}

describe("zambil preview command", () => {
  test("is a user command with a one-line summary and the cwd option after the repo option", () => {
    expect({
      audience: previewCommand.audience,
      summary: previewCommand.summary,
      flags: previewCommand.options?.map((option) => option.flag),
    }).toEqual({
      audience: undefined,
      summary: expect.stringMatching(/^[^\n]+$/),
      flags: ["--repo <path>", "--cwd <folder>"],
    });
  });

  test("a prompt that is a slash command reads as no text, so no similarity problem is printed", async () => {
    const scenario = createScenario();
    const result = await run(scenario, { args: ["--repo", scenario.repo, "/clear"] });
    expect({ code: result.code, stdout: result.stdout, stderr: result.stderr }).toEqual({
      code: 0,
      stdout: expect.stringMatching(TOOK),
      stderr: "",
    });
  });

  test("--cwd with a relative folder resolves against the working folder", async () => {
    const scenario = createScenario("/work");
    const relative = await run(scenario, {
      args: ["--cwd", "app", "--repo", scenario.repo, "fix"],
    });
    const absolute = await run(scenario, {
      args: ["--cwd", "/work/app", "--repo", scenario.repo, "fix"],
    });
    expect({ code: relative.code, stdout: relative.stdout.replace(/Took .*\n$/, "") }).toEqual({
      code: absolute.code,
      stdout: absolute.stdout.replace(/Took .*\n$/, ""),
    });
    expect(relative.code).toBe(0);
  });

  test("a prompt with only --cwd and no words still reports the empty prompt before the folder", async () => {
    const scenario = createScenario();
    const result = await run(scenario, { args: ["--cwd", "/work/app"] });
    expect(result).toEqual({
      code: 2,
      stdout: "",
      stderr: expect.stringContaining("zambil preview: Give a prompt"),
    });
  });

  test("a value for an option that needs one and is missing gives the parse error with exit 2", async () => {
    const scenario = createScenario();
    const result = await run(scenario, { args: ["--repo", scenario.repo, "--cwd"] });
    expect({
      code: result.code,
      stdout: result.stdout,
      stderrEndsWithUsage: result.stderr.endsWith(`\n${USAGE_LINE}\n`),
    }).toEqual({ code: 2, stdout: "", stderrEndsWithUsage: true });
  });

  test("a --cwd folder that does not exist gives the not-a-folder error with exit 2", async () => {
    const scenario = createScenario();
    const result = await run(scenario, {
      args: ["--cwd", "/work/missing", "--repo", scenario.repo, "fix"],
    });
    expect({ code: result.code, stdout: result.stdout, stderr: result.stderr }).toEqual({
      code: 2,
      stdout: "",
      stderr: expect.stringContaining("/work/missing is not a folder."),
    });
  });

  test("a repo that cannot be opened writes nothing to standard output", async () => {
    const scenario = createScenario();
    const result = await run(scenario, {
      args: ["--repo", `${scenario.workingFolder}/missing`, "fix"],
    });
    expect({ code: result.code, stdout: result.stdout }).toEqual({ code: 2, stdout: "" });
  });

  test("a successful run prints the timing line last and nothing on the usage path", async () => {
    const scenario = createScenario();
    const result = await run(scenario, { args: ["--repo", scenario.repo, "fix", "z:deploy"] });
    expect({ code: result.code, stdout: result.stdout.split("\n").at(-2) }).toEqual({
      code: 0,
      stdout: expect.stringMatching(/^Took \d+ ms/),
    });
  });

  test("a scoped note is matched by the place that the fake disk gives the folder, with no real disk read", async () => {
    const scenario = createScenario();
    const placeFiles: ProjectPlaceFiles = {
      lstat: (path) => (path === "/work/app/.git" ? { isDirectory: () => false } : undefined),
      readText: (path) => {
        if (path === "/work/app/.git") return "gitdir: /store/webshop/.git/worktrees/app\n";
        throw new Error(`no file ${path}`);
      },
      realpath: (path) => path,
    };
    const repo = memoryRepoFiles("/repo", {
      "shop.md": "---\nhooks: prompt\nprojects: [webshop]\n---\nWork rule.\n",
    });
    const result = await run(
      { ...scenario, files: repo },
      {
        args: ["--repo", scenario.repo, "--cwd", "app", "fix", "deploy"],
        placeFiles,
      },
    );
    expect({
      code: result.code,
      stderr: result.stderr,
      body: result.stdout.includes("Work rule."),
    }).toEqual({
      code: 0,
      stderr: "",
      body: true,
    });
  });
});
