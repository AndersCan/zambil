import { describe, expect, test } from "vite-plus/test";
import { previewCommand, runPreviewCommand } from "./preview-command.ts";
import { join } from "node:path";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";
import { repoOptionHelp } from "../parse-command-args.ts";

const USAGE_LINE = "Usage: zambil preview [--repo <path>] [--cwd <folder>] [--] <prompt>...";
const EMPTY_PROMPT_LINE =
  'zambil preview: Give a prompt, for example: zambil preview "fix the deploy script".';
const NO_MODEL =
  /^zambil preview: no similar notes, because .+\.( Run `zambil index --repo .+`\.)?\n/m;
const TOOK = /\nTook \d+ ms, \d+ ms of it to find similar notes\.\n$/;
const BODY = "Deploy with the blue script.";

interface RunOptions {
  args: string[];
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripTook(text: string): string {
  return text.replace(/Took .*\n$/, "");
}

/** The folders that exist in this test: only the working folder. Nothing is read from the disk. */
const folders = new Set(["/work"]);

/** A memory notes repo at /repo with one note `deploy.md`, and a working folder in the fake folder set. */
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
      "deploy.md": `---\ndescription: How to deploy.\n---\n\n${BODY}\n`,
    }),
  };
}

type Scenario = ReturnType<typeof createScenario>;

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
  });
  return { code, stdout, stderr };
}

describe("zambil preview contract", () => {
  test("usage is the exact usage line", () => {
    expect(previewCommand.usage).toEqual(USAGE_LINE);
  });

  test("options are the repo option, then the cwd option", () => {
    expect(previewCommand.options).toEqual([
      repoOptionHelp,
      {
        flag: "--cwd <folder>",
        text: "The folder where the agent works, for notes with projects or paths. Without it, the current folder.",
      },
    ]);
  });

  test("the positionals after the flags join with spaces, so z:deploy recalls its note", async () => {
    const scenario = createScenario();
    const result = await run(scenario, {
      args: ["--repo", scenario.repo, "fix", "z:deploy", "now"],
    });
    expect({ code: result.code, stdout: result.stdout, stderr: result.stderr }).toEqual({
      code: 0,
      stdout: expect.stringContaining(BODY),
      stderr: expect.stringMatching(NO_MODEL),
    });
  });

  test("positionals after -- join too, so the prompt keeps --force before z:deploy", async () => {
    const scenario = createScenario();
    const result = await run(scenario, {
      args: ["--repo", scenario.repo, "--", "--force", "z:deploy"],
    });
    expect({ code: result.code, stdout: result.stdout, stderr: result.stderr }).toEqual({
      code: 0,
      stdout: expect.stringContaining(BODY),
      stderr: expect.stringMatching(NO_MODEL),
    });
  });

  test("no prompt words gives the empty-prompt error with exit 2", async () => {
    const scenario = createScenario();
    const result = await run(scenario, { args: ["--repo", scenario.repo] });
    expect(result).toEqual({
      code: 2,
      stdout: "",
      stderr: `${EMPTY_PROMPT_LINE}\n${USAGE_LINE}\n`,
    });
  });

  test("a prompt that is only blanks after trim gives the empty-prompt error with exit 2", async () => {
    const scenario = createScenario();
    const result = await run(scenario, { args: ["--repo", scenario.repo, "--", " ", "  "] });
    expect(result).toEqual({
      code: 2,
      stdout: "",
      stderr: `${EMPTY_PROMPT_LINE}\n${USAGE_LINE}\n`,
    });
  });

  test("the empty-prompt check comes before the folder check", async () => {
    const scenario = createScenario();
    const result = await run(scenario, { args: ["--cwd", "nope", "--repo", scenario.repo] });
    expect(result).toEqual({
      code: 2,
      stdout: "",
      stderr: `${EMPTY_PROMPT_LINE}\n${USAGE_LINE}\n`,
    });
  });

  test("a --cwd that is not an existing folder gives the not-a-folder error with exit 2", async () => {
    const scenario = createScenario();
    const result = await run(scenario, { args: ["--cwd", "nope", "--repo", scenario.repo, "fix"] });
    expect({ code: result.code, stdout: result.stdout, stderr: result.stderr }).toEqual({
      code: 2,
      stdout: "",
      stderr: `zambil preview: ${join(scenario.workingFolder, "nope")} is not a folder.\n${USAGE_LINE}\n`,
    });
  });

  test("a --cwd that names a file, not a folder, gives the not-a-folder error with exit 2", async () => {
    const scenario = createScenario();
    const filePath = "/work/deploy.md";
    const result = await run(scenario, {
      args: ["--cwd", filePath, "--repo", scenario.repo, "fix"],
    });
    expect({ code: result.code, stdout: result.stdout, stderr: result.stderr }).toEqual({
      code: 2,
      stdout: "",
      stderr: `zambil preview: ${filePath} is not a folder.\n${USAGE_LINE}\n`,
    });
  });

  test("--cwd with an empty value behaves like no --cwd flag", async () => {
    const scenario = createScenario();
    const withEmpty = await run(scenario, {
      args: ["--cwd", "", "--repo", scenario.repo, "fix", "z:deploy"],
    });
    const withoutFlag = await run(scenario, { args: ["--repo", scenario.repo, "fix", "z:deploy"] });
    expect({ ...withEmpty, stdout: stripTook(withEmpty.stdout) }).toEqual({
      ...withoutFlag,
      stdout: stripTook(withoutFlag.stdout),
    });
  });

  test("the folder check comes before the repo check", async () => {
    const scenario = createScenario();
    const badRepo = join(scenario.workingFolder, "no-repo");
    const result = await run(scenario, { args: ["--cwd", "nope", "--repo", badRepo, "fix"] });
    expect({ code: result.code, stdout: result.stdout, stderr: result.stderr }).toEqual({
      code: 2,
      stdout: "",
      stderr: `zambil preview: ${join(scenario.workingFolder, "nope")} is not a folder.\n${USAGE_LINE}\n`,
    });
  });

  test("a --repo that cannot be opened gives a one-line error with exit 2", async () => {
    const scenario = createScenario();
    const badRepo = join(scenario.workingFolder, "no-repo");
    const result = await run(scenario, { args: ["--repo", badRepo, "fix"] });
    expect({ code: result.code, stdout: result.stdout, stderr: result.stderr }).toEqual({
      code: 2,
      stdout: "",
      stderr: `zambil preview: The configuration repo ${badRepo} does not exist.\nThe path comes from --repo "${badRepo}". Fix the path, or create the folder.\n`,
    });
  });

  test("an unknown option gives the parse error with the usage line and exit 2", async () => {
    const scenario = createScenario();
    const result = await run(scenario, { args: ["--bogus", "--repo", scenario.repo, "fix"] });
    expect({ code: result.code, stdout: result.stdout, stderr: result.stderr }).toEqual({
      code: 2,
      stdout: "",
      stderr: `zambil preview: This command has no option "--bogus". It takes --repo, --cwd and --help.\nIf "--bogus" is not meant as an option, write -- before it, after the other options.\n${USAGE_LINE}\n`,
    });
  });

  test("with no model, stderr names the reason and the index command for --repo", async () => {
    const scenario = createScenario();
    const result = await run(scenario, { args: ["--repo", scenario.repo, "fix", "iterating"] });
    const indexLine = new RegExp(
      `^zambil preview: no similar notes, because .+\\. Run \`zambil index --repo ${escapeRegExp(scenario.repo)}\`\\.\\n`,
      "m",
    );
    expect({ code: result.code, stdout: result.stdout, stderr: result.stderr }).toEqual({
      code: 0,
      stdout: expect.stringMatching(TOOK),
      stderr: expect.stringMatching(indexLine),
    });
  });

  test("a run with no model ends stdout with the timing line and exits 0", async () => {
    const scenario = createScenario();
    const result = await run(scenario, { args: ["--repo", scenario.repo, "fix", "iterating"] });
    expect({ code: result.code, stdout: result.stdout, stderr: result.stderr }).toEqual({
      code: 0,
      stdout: expect.stringMatching(TOOK),
      stderr: expect.stringMatching(NO_MODEL),
    });
  });
});
