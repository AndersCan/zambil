import { afterEach, describe, expect, test } from "vite-plus/test";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { runPreviewCommand } from "./preview-command.ts";
import { join } from "node:path";
import { tmpdir } from "node:os";

const BODY = "Deploy with the blue script.";

interface RunOptions {
  args: string[];
}

const createdFolders: string[] = [];

afterEach(async () => {
  await Promise.all(
    createdFolders.splice(0).map((folder) => rm(folder, { recursive: true, force: true })),
  );
});

/** A fresh notes repo with one note `deploy.md`, a working folder, and empty home, cache and config folders. */
async function createScenario() {
  const root = await mkdtemp(join(tmpdir(), "zambil-preview-contract-"));
  createdFolders.push(root);
  const repo = join(root, "notes");
  const workingFolder = join(root, "work");
  const environment = {
    home: join(root, "home"),
    workingFolder,
    cacheHome: join(root, "cache"),
    configHome: join(root, "config"),
  };
  await Promise.all(
    [repo, workingFolder, environment.home, environment.cacheHome, environment.configHome].map(
      (folder) => mkdir(folder, { recursive: true }),
    ),
  );
  await writeFile(join(repo, "deploy.md"), `---\ndescription: How to deploy.\n---\n\n${BODY}\n`);
  return { repo, workingFolder, environment };
}

type Scenario = Awaited<ReturnType<typeof createScenario>>;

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
  });
  return { code, stdout, stderr };
}

describe("zambil preview contract", () => {
  test("the command writes no session file", async () => {
    const scenario = await createScenario();
    await run(scenario, { args: ["--repo", scenario.repo, "fix", "z:deploy"] });
    const folders = [
      scenario.environment.home,
      scenario.environment.cacheHome,
      scenario.environment.configHome,
    ];
    const files = (
      await Promise.all(folders.map((folder) => readdir(folder, { recursive: true })))
    ).flat();
    expect({ sessionFiles: files.filter((name) => /session/i.test(name)) }).toEqual({
      sessionFiles: [],
    });
  });
});
