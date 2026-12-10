import { harness } from "../harness.ts";
import { describe, expect, test } from "vite-plus/test";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { findSessionProblems } from "./session-problems.ts";
import { join } from "node:path";
import { loadRepo } from "@zambil/core/load-repo";
import { tmpdir } from "node:os";
import { writeTestRepo } from "@zambil/core/write-test-repo";

const notes = {
  "welcome.md": "---\ndescription: Welcome.\nhooks: session-start\n---\nHello.\n",
};

/** A config whose default harness folder holds the settings that the test writes. */
async function setup(settings: unknown) {
  const home = await mkdtemp(join(tmpdir(), "zambil-session-problems-"));
  const claudeConfigFolder = join(home, ".claude");
  await mkdir(claudeConfigFolder, { recursive: true });
  await writeFile(join(claudeConfigFolder, "settings.json"), JSON.stringify(settings));
  const cacheHome = join(home, "cache");
  const config = {
    environment: { home, workingFolder: home, cacheHome },
    variables: { CLAUDE_CONFIG_DIR: claudeConfigFolder },
  };
  const repo = loadRepo(await writeTestRepo(notes));
  if (!repo.ok) throw new Error("no repo");
  return { config, repo: repo.value };
}

/** A settings file with the zambil prompt hook and nothing else. */
const promptOnly = {
  hooks: {
    UserPromptSubmit: [
      { hooks: [{ type: "command", command: "zambil hook --repo /notes", timeout: 10 }] },
    ],
  },
};

describe("findSessionProblems", () => {
  test("names no hook that the session itself runs, even when it is not in the settings yet", async () => {
    const { config, repo } = await setup(promptOnly);
    const problems = await findSessionProblems(repo, { config, hook: "session-start" });
    expect(problems.filter((problem) => problem.includes("do not reach"))).toEqual([]);
  });

  test("names a missing hook of a note when the settings hold zambil hooks, and the session runs another hook", async () => {
    const { config, repo } = await setup(promptOnly);
    const problems = await findSessionProblems(repo, { config, hook: "prompt" });
    expect(problems.filter((problem) => problem.includes("do not reach"))).toEqual([
      "The notes for session-start do not reach the agent, because no zambil hook runs there.",
    ]);
  });

  test("checks nothing about hooks when the settings hold no zambil hook", async () => {
    const { config, repo } = await setup({});
    const problems = await findSessionProblems(repo, { config, hook: "prompt" });
    expect(problems.filter((problem) => problem.includes("do not reach"))).toEqual([]);
  });

  test("says that the settings cannot be read when they hold a hooks value that is not an object", async () => {
    const { config, repo } = await setup({ hooks: 1 });
    const problems = await findSessionProblems(repo, { config, hook: "prompt" });
    expect(problems.filter((problem) => problem.includes("cannot be read"))).toEqual([
      `The ${harness.name} settings ${config.variables.CLAUDE_CONFIG_DIR}/settings.json cannot be read.`,
    ]);
  });
});
