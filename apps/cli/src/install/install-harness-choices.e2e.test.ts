import { chmod, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { describe, expect, test } from "vite-plus/test";
import type { CliConfig } from "../config.ts";
import type { Command } from "../command.ts";
import { existsSync } from "node:fs";
import { installCommand } from "./install-command.ts";
import { join } from "node:path";
import { saveSkillText } from "@zambil/claude-code/save-skill";
import { tmpdir } from "node:os";
import { uninstallCommand } from "./uninstall-command.ts";
import { writeTestRepo } from "@zambil/core/write-test-repo";

const notes = {
  "welcome.md": "---\ndescription: Welcome.\nhooks: [session-start]\n---\nHello.\n",
};

/** A home folder with a `zambil` program on the path and a configuration repo. */
async function testMachine(): Promise<{ config: CliConfig; repo: string; home: string }> {
  const home = await mkdtemp(join(tmpdir(), "zambil-choices-"));
  const bin = join(home, "bin");
  await mkdir(bin);
  await writeFile(join(bin, "zambil"), "#!/bin/sh\n");
  await chmod(join(bin, "zambil"), 0o755);
  const repo = await writeTestRepo(notes);
  const environment = { home, workingFolder: home, cacheHome: join(home, "cache") };
  const config = { environment, searchPath: [bin] };
  return { config, repo, home };
}

async function run(command: Command, config: CliConfig, args: string[]): Promise<number> {
  return command.run({
    args,
    config,
    input: { readAll: () => Promise.resolve("") },
    output: { write: () => {}, error: () => {} },
    now: new Date(2026, 10, 27, 9, 0),
  });
}

describe("harness choices in install and uninstall", () => {
  test("the default hook has no --harness flag, and the OpenCode hook has one", async () => {
    const { config, repo, home } = await testMachine();
    await run(installCommand, config, ["--repo", repo, "--offline"]);
    const claudeSettings = await readFile(join(home, ".claude", "settings.json"), "utf8");
    const opencode = await mkdtemp(join(tmpdir(), "zambil-choices-oc-"));
    await run(installCommand, { ...config, variables: { OPENCODE_CONFIG_DIR: opencode } }, [
      "--repo",
      repo,
      "--offline",
      "--harness",
      "opencode",
    ]);
    const openCodeHooks = await readFile(join(opencode, "zambil.json"), "utf8");
    expect({
      claudeHasFlag: claudeSettings.includes("--harness"),
      openCodeHasFlag: openCodeHooks.includes(" --harness opencode"),
    }).toEqual({ claudeHasFlag: false, openCodeHasFlag: true });
  });

  test("install for OpenCode keeps the zambil-save skill, and install for the default harness removes it", async () => {
    const { config, repo, home } = await testMachine();
    const skill = join(home, ".claude", "skills", "zambil-save", "SKILL.md");
    await mkdir(join(skill, ".."), { recursive: true });
    await writeFile(skill, saveSkillText({ repoRoot: repo }));
    const opencode = await mkdtemp(join(tmpdir(), "zambil-choices-oc-"));
    await run(installCommand, { ...config, variables: { OPENCODE_CONFIG_DIR: opencode } }, [
      "--repo",
      repo,
      "--offline",
      "--harness",
      "opencode",
    ]);
    const keptForOpenCode = existsSync(skill);
    await run(installCommand, config, ["--repo", repo, "--offline"]);
    const keptForClaude = existsSync(skill);
    expect({ keptForOpenCode, keptForClaude }).toEqual({
      keptForOpenCode: true,
      keptForClaude: false,
    });
  });

  test("uninstall for OpenCode keeps zambil.json when it still holds other settings", async () => {
    const { config, repo } = await testMachine();
    const opencode = await mkdtemp(join(tmpdir(), "zambil-choices-oc-"));
    const openCodeConfig = { ...config, variables: { OPENCODE_CONFIG_DIR: opencode } };
    const hooks = join(opencode, "zambil.json");
    await run(installCommand, openCodeConfig, [
      "--repo",
      repo,
      "--offline",
      "--harness",
      "opencode",
    ]);
    const installed = JSON.parse(await readFile(hooks, "utf8"));
    await writeFile(hooks, JSON.stringify({ ...installed, theme: "dark" }));
    const code = await run(uninstallCommand, openCodeConfig, ["--harness", "opencode"]);
    const left = JSON.parse(await readFile(hooks, "utf8"));
    expect({ code, theme: left.theme, hooksLeft: left.hooks }).toEqual({
      code: 0,
      theme: "dark",
      hooksLeft: {},
    });
  });
});
