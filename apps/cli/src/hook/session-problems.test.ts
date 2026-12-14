import { harness } from "../harness.ts";
import { describe, expect, test } from "vite-plus/test";
import { findSessionProblems } from "./session-problems.ts";
import { loadRepo } from "@zambil/core/load-repo";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";
import { right } from "@zambil/core/either";

const notes = {
  "welcome.md": "---\ndescription: Welcome.\nhooks: session-start\n---\nHello.\n",
};

/** Settings that the fake file holds, read as the real reader would return them. */
function fakeSettings(settings: Record<string, unknown>) {
  return () => Promise.resolve(right(settings));
}

/** A model that is ready, so that no test checks the disk for it. */
function fakeReadyModel() {
  return Promise.resolve("ready" as const);
}

/**
 * A config whose default harness folder holds the settings that the test gives, and a model that is
 * ready. Nothing is read from the disk.
 */
function setup(settings: Record<string, unknown>) {
  const home = "/home/ada";
  const claudeConfigFolder = `${home}/.claude`;
  const config = {
    environment: { home, workingFolder: home, cacheHome: `${home}/cache` },
    variables: { CLAUDE_CONFIG_DIR: claudeConfigFolder },
  };
  const root = "/repo";
  const repo = loadRepo(root, { files: memoryRepoFiles(root, notes) });
  if (!repo.ok) throw new Error("no repo");
  return {
    config,
    repo: repo.value,
    readSettingsFile: fakeSettings(settings),
    checkModel: fakeReadyModel,
  };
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
    const { config, repo, readSettingsFile, checkModel } = setup(promptOnly);
    const problems = await findSessionProblems(repo, {
      config,
      hook: "session-start",
      readSettingsFile,
      checkModel,
    });
    expect(problems.filter((problem) => problem.includes("do not reach"))).toEqual([]);
  });

  test("names a missing hook of a note when the settings hold zambil hooks, and the session runs another hook", async () => {
    const { config, repo, readSettingsFile, checkModel } = setup(promptOnly);
    const problems = await findSessionProblems(repo, {
      config,
      hook: "prompt",
      readSettingsFile,
      checkModel,
    });
    expect(problems.filter((problem) => problem.includes("do not reach"))).toEqual([
      "The notes for session-start do not reach the agent, because no zambil hook runs there.",
    ]);
  });

  test("checks nothing about hooks when the settings hold no zambil hook", async () => {
    const { config, repo, readSettingsFile, checkModel } = setup({});
    const problems = await findSessionProblems(repo, {
      config,
      hook: "prompt",
      readSettingsFile,
      checkModel,
    });
    expect(problems.filter((problem) => problem.includes("do not reach"))).toEqual([]);
  });

  test("says that the settings cannot be read when they hold a hooks value that is not an object", async () => {
    const { config, repo, readSettingsFile, checkModel } = setup({ hooks: 1 });
    const problems = await findSessionProblems(repo, {
      config,
      hook: "prompt",
      readSettingsFile,
      checkModel,
    });
    expect(problems.filter((problem) => problem.includes("cannot be read"))).toEqual([
      `The ${harness.name} settings ${config.variables.CLAUDE_CONFIG_DIR}/settings.json cannot be read.`,
    ]);
  });
});
