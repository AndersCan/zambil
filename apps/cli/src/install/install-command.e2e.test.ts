import { harness } from "../harness.ts";
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { describe, expect, test } from "vite-plus/test";
import { dirname, join } from "node:path";
import type { CliConfig } from "../config.ts";
import type { Command } from "../command.ts";
import { existsSync } from "node:fs";
import { hookCommandLine } from "./hook-line/hook-command-line.ts";
import { installCommand } from "./install-command.ts";
import { saveSkillText } from "@zambil/claude-code/save-skill";
import { tmpdir } from "node:os";
import { uninstallCommand } from "./uninstall-command.ts";
import { writeTestRepo } from "@zambil/core/write-test-repo";
const notes = {
  "welcome.md": "---\ndescription: Welcome.\nhooks: [session-start]\n---\nHello.\n",
  "shell.md":
    "---\ndescription: Shell.\nhooks: [subagent-start, Notification]\n---\nQuote paths.\n",
};

/** Settings of the user from before the install: other keys and a hook of their own. */
const userSettings = {
  model: "opus",
  hooks: {
    PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "npm run lint" }] }],
  },
};

interface Machine {
  config: CliConfig;
  repo: string;
  settings: string;
  skill: string;
  zambil: string;
  userConfig: string;
  nodeFolders: string[];
}

/** A `node` in the folder of one version, and a link to it in a folder that a version manager updates. */
async function writeNode(home: string): Promise<string[]> {
  const version = join(home, "versions", "24.1.0", "bin");
  const shims = join(home, "shims");
  await mkdir(version, { recursive: true });
  await mkdir(shims);
  await writeFile(join(version, "node"), "#!/bin/sh\n");
  await chmod(join(version, "node"), 0o755);
  await symlink(join(version, "node"), join(shims, "node"));
  return [shims, version];
}

/** A home folder with a default harness folder, a `zambil` program on the path and a configuration repo. */
async function testMachine(): Promise<Machine> {
  const home = await mkdtemp(join(tmpdir(), "zambil-home-"));
  const bin = join(home, "bin");
  const zambil = join(bin, "zambil");
  await mkdir(bin);
  await writeFile(zambil, "#!/bin/sh\n");
  await chmod(zambil, 0o755);
  const claude = join(home, "claude");
  await mkdir(claude);
  const settings = join(claude, "settings.json");
  await writeFile(settings, `${JSON.stringify(userSettings, undefined, 4)}\n`);
  const repo = await writeTestRepo(notes);
  const nodeFolders = await writeNode(home);
  const environment = { home, workingFolder: home, cacheHome: join(home, "cache") };
  const searchPath = ["relative/bin", bin, nodeFolders[0] ?? ""];
  const config = { environment, variables: { CLAUDE_CONFIG_DIR: claude }, searchPath };
  const skill = join(claude, "skills", "zambil-save", "SKILL.md");
  const userConfig = join(home, ".config", "zambil", "config.json");
  return { config, repo, settings, skill, zambil, userConfig, nodeFolders };
}

interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

interface RunOptions {
  config: CliConfig;
  args: string[];
}

async function run(command: Command, options: RunOptions): Promise<RunResult> {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const code = await command.run({
    args: options.args,
    config: options.config,
    input: { readAll: () => Promise.resolve("") },
    output: { write: (text) => stdout.push(text), error: (text) => stderr.push(text) },
    now: new Date(2026, 10, 27, 9, 0),
  });
  return { code, stdout: stdout.join(""), stderr: stderr.join("") };
}

async function readNotes(repo: string): Promise<Record<string, string>> {
  const names = await readdir(repo);
  const entries = await Promise.all(
    names.map(async (name) => [name, await readFile(join(repo, name), "utf8")] as const),
  );
  return Object.fromEntries(entries);
}

describe("zambil install and zambil uninstall", () => {
  test("install adds the hooks that notes name and no skill, a second run changes nothing, uninstall removes them", async () => {
    const machine = await testMachine();
    const { config, repo, settings } = machine;
    const args = ["--repo", repo, "--offline"];
    const first = await run(installCommand, { config, args });
    const installedText = await readFile(settings, "utf8");
    const hasSkillFolder = existsSync(dirname(dirname(machine.skill)));
    const second = await run(installCommand, { config, args });
    const secondText = await readFile(settings, "utf8");
    const removed = await run(uninstallCommand, { config, args: [] });
    const removedSettings = JSON.parse(await readFile(settings, "utf8"));
    const again = await run(uninstallCommand, { config, args: [] });

    const cache = join(config.environment.cacheHome ?? "", "zambil", "node-compile-cache");
    const command = hookCommandLine({
      zambilPath: machine.zambil,
      repoRoot: repo,
      compileCache: cache,
      nodeFolders: machine.nodeFolders,
    });
    const handler = { type: "command", command, timeout: 10 };
    expect({
      first: { ...first, stderr: first.stderr.split("\n") },
      installed: JSON.parse(installedText),
      hasSkillFolder,
      second,
      isSame: secondText === installedText,
      removed,
      removedSettings,
      again: again.stdout,
      notes: await readNotes(repo),
      userConfig: JSON.parse(await readFile(machine.userConfig, "utf8")),
    }).toEqual({
      first: {
        code: 1,
        stdout: [
          "Skipped the model, because of --offline. Run this command again when you are online.",
          `Installed the zambil hooks (session-start, prompt, subagent-start) in ${settings}.`,
          `The hooks read the configuration repo ${repo}.`,
          `Saved the configuration repo ${repo} in ${machine.userConfig}.`,
          `Start a new ${harness.name} session to load the hooks. Run zambil install again after a note names a new hook, or after you change the version of Node.`,
          "",
        ].join("\n"),
        stderr: [
          "Checked 2 notes: 1 error and 0 warnings.",
          expect.stringMatching(/^ {2}shell\.md: error: `hooks` names "Notification"/),
          "Run zambil check after a fix to see the problems that are left.",
          "",
        ],
      },
      installed: {
        model: "opus",
        hooks: {
          PreToolUse: userSettings.hooks.PreToolUse,
          SessionStart: [{ hooks: [handler] }],
          UserPromptSubmit: [{ hooks: [handler] }],
          SubagentStart: [{ hooks: [handler] }],
        },
      },
      hasSkillFolder: false,
      second: {
        code: 1,
        stdout: expect.stringContaining(
          `In ${settings}, the zambil hooks (session-start, prompt, subagent-start) are up to date.`,
        ),
        stderr: expect.stringContaining("Checked 2 notes: 1 error and 0 warnings."),
      },
      isSame: true,
      removed: {
        code: 0,
        stdout: [
          `Removed the zambil hooks from ${settings}.`,
          `zambil changed no note. Start a new ${harness.name} session to stop the hooks.`,
          "",
        ].join("\n"),
        stderr: "",
      },
      removedSettings: userSettings,
      again: `${settings} has no zambil hooks.\nzambil changed no note.\n`,
      notes,
      userConfig: { repo },
    });
  });

  test("installs into settings that start with a byte order mark", async () => {
    const { config, settings } = await testMachine();
    const repo = await writeTestRepo({ "welcome.md": notes["welcome.md"] });
    const args = ["--repo", repo, "--offline"];
    const plain = await run(installCommand, { config, args });
    const settingsOfPlain = await readFile(settings, "utf8");
    await writeFile(settings, `\uFEFF${JSON.stringify(userSettings)}`);
    const marked = await run(installCommand, { config, args });
    const settingsOfMarked = await readFile(settings, "utf8");
    expect({ codes: [plain.code, marked.code], settings: settingsOfMarked }).toEqual({
      codes: [0, 0],
      settings: settingsOfPlain,
    });
  });

  test("install changes nothing when zambil is not on the path or the settings are not JSON", async () => {
    const machine = await testMachine();
    const { repo, settings } = machine;
    const args = ["--repo", repo, "--offline"];
    const noPath = await run(installCommand, {
      config: { ...machine.config, searchPath: [] },
      args,
    });
    await writeFile(settings, "{ model: opus\n");
    const broken = await run(installCommand, { config: machine.config, args });
    expect({
      noPath: { code: noPath.code, firstLine: noPath.stderr.split("\n")[0] },
      broken: { code: broken.code, stderr: broken.stderr },
      settings: await readFile(settings, "utf8"),
      hasSkill: existsSync(machine.skill),
      hasUserConfig: existsSync(machine.userConfig),
    }).toEqual({
      noPath: {
        code: 2,
        firstLine:
          "zambil is not on your PATH. The agent runs zambil by name. Install it, then run zambil install again:",
      },
      broken: {
        code: 1,
        stderr: expect.stringMatching(
          /^zambil changed nothing in .*settings\.json: it is not valid JSON: /,
        ),
      },
      settings: "{ model: opus\n",
      hasSkill: false,
      hasUserConfig: false,
    });
  });

  test("install reports the errors that zambil check finds, installs the hooks and exits with 1", async () => {
    const machine = await testMachine();
    const note = "---\ndescription: Deploy.\n---\nShip it.\n";
    const repo = await writeTestRepo({ "ops/deploy.md": note, "web/deploy.md": note });
    const result = await run(installCommand, {
      config: machine.config,
      args: ["--repo", repo, "--offline"],
    });
    const installed = JSON.parse(await readFile(machine.settings, "utf8"));
    expect({
      code: result.code,
      stderr: result.stderr.split("\n"),
      hooks: Object.keys(installed.hooks),
    }).toEqual({
      code: 1,
      stderr: [
        "Checked 2 notes: 1 error and 0 warnings.",
        '  ops/deploy.md: error: the name "deploy" is used by 2 notes: ops/deploy.md, web/deploy.md',
        "Run zambil check after a fix to see the problems that are left.",
        "",
      ],
      hooks: ["PreToolUse", "UserPromptSubmit"],
    });
  });

  test("a SessionStart note gives only that hook, and install removes it when no note names it", async () => {
    const machine = await testMachine();
    const { config, settings } = machine;
    const repo = await writeTestRepo({ "a.md": "---\nhooks: [session-start]\n---\nA.\n" });
    const args = ["--repo", repo, "--offline"];
    await run(installCommand, { config, args });
    const one = JSON.parse(await readFile(settings, "utf8")).hooks;
    await writeFile(join(repo, "a.md"), "A.\n");
    const dropped = await run(installCommand, { config, args });
    const none = await readFile(settings, "utf8");
    const again = await run(installCommand, { config, args });
    expect({
      one: Object.keys(one),
      foreign: one.PreToolUse,
      dropped: dropped.stdout.split("\n"),
      none: Object.keys(JSON.parse(none).hooks),
      again: again.stdout.split("\n").slice(1),
      isSame: (await readFile(settings, "utf8")) === none,
    }).toEqual({
      one: ["PreToolUse", "SessionStart", "UserPromptSubmit"],
      foreign: userSettings.hooks.PreToolUse,
      dropped: [
        "Skipped the model, because of --offline. Run this command again when you are online.",
        `Installed the zambil hooks (prompt) in ${settings}.`,
        `The hooks read the configuration repo ${repo}.`,
        "Checked 1 note: no problems.",
        `Start a new ${harness.name} session to load the hooks. Run zambil install again after a note names a new hook, or after you change the version of Node.`,
        "",
      ],
      none: ["PreToolUse", "UserPromptSubmit"],
      again: [
        `In ${settings}, the zambil hooks (prompt) are up to date.`,
        `The hooks read the configuration repo ${repo}.`,
        "Checked 1 note: no problems.",
        `Start a new ${harness.name} session to load the hooks. Run zambil install again after a note names a new hook, or after you change the version of Node.`,
        "",
      ],
      isSame: true,
    });
  });

  test("install connects only the prompt hook when no note names a hook, and no skill", async () => {
    const machine = await testMachine();
    await rm(machine.settings);
    const repo = await writeTestRepo({ "a.md": "A.\n" });
    const result = await run(installCommand, {
      config: machine.config,
      args: ["--repo", repo, "--offline"],
    });
    const hooks = JSON.parse(await readFile(machine.settings, "utf8")).hooks;
    expect({
      code: result.code,
      hooks: Object.keys(hooks),
      handlers: hooks.UserPromptSubmit.flatMap((entry: { hooks: unknown[] }) => entry.hooks).length,
      hasSkill: existsSync(machine.skill),
    }).toEqual({ code: 0, hooks: ["UserPromptSubmit"], handlers: 1, hasSkill: false });
  });

  test("install and uninstall remove the zambil-save skill that zambil wrote, for any notes folder", async () => {
    const machine = await testMachine();
    const { config, repo, skill } = machine;
    const old = saveSkillText({ repoRoot: "/home/ada/old notes" });
    await mkdir(dirname(skill), { recursive: true });
    await writeFile(skill, old);
    const installed = await run(installCommand, { config, args: ["--repo", repo, "--offline"] });
    const hasFolderAfterInstall = existsSync(dirname(skill));
    await mkdir(dirname(skill), { recursive: true });
    await writeFile(skill, old);
    await writeFile(join(dirname(skill), "mine.md"), "Mine.\n");
    const removed = await run(uninstallCommand, { config, args: [] });
    const line = `Removed the zambil-save skill from ${skill}.`;
    expect({
      install: installed.stdout.split("\n").includes(line),
      hasFolderAfterInstall,
      uninstall: removed.stdout.split("\n").includes(line),
      left: await readdir(dirname(skill)),
    }).toEqual({ install: true, hasFolderAfterInstall: false, uninstall: true, left: ["mine.md"] });
  });

  test("install and uninstall keep a zambil-save skill that the user edited, and say so", async () => {
    const machine = await testMachine();
    const { config, repo, skill } = machine;
    const edited = `${saveSkillText({ repoRoot: repo })}Also tag each note.\n`;
    await mkdir(dirname(skill), { recursive: true });
    await writeFile(skill, edited);
    const installed = await run(installCommand, { config, args: ["--repo", repo, "--offline"] });
    const removed = await run(uninstallCommand, { config, args: [] });
    const line = `Kept ${skill}, because it is not the text that zambil wrote.`;
    expect({
      install: installed.stdout.split("\n").includes(line),
      uninstall: removed.stdout.split("\n").includes(line),
      text: await readFile(skill, "utf8"),
    }).toEqual({ install: true, uninstall: true, text: edited });
  });

  test("keeps a zambil-save skill that it cannot read or remove, and reports why", async () => {
    const machine = await testMachine();
    const { config, skill } = machine;
    await mkdir(skill, { recursive: true });
    const unreadable = await run(uninstallCommand, { config, args: [] });
    await rm(skill, { recursive: true });
    await writeFile(skill, saveSkillText({ repoRoot: "/home/ada/notes" }));
    await writeFile(machine.settings, "{ model: opus\n");
    const brokenSettings = await run(uninstallCommand, { config, args: [] });
    const goneWithBrokenSettings = !existsSync(skill);
    await writeFile(machine.settings, "{}\n");
    await mkdir(dirname(skill), { recursive: true });
    await writeFile(skill, saveSkillText({ repoRoot: "/home/ada/notes" }));
    await chmod(dirname(skill), 0o555);
    const locked = await run(uninstallCommand, { config, args: [] });
    await chmod(dirname(skill), 0o755);
    expect({
      unreadable: unreadable.stderr,
      locked: locked.stderr,
      saysRemoved: locked.stdout.includes("Removed the zambil-save skill"),
      isThere: existsSync(skill),
      brokenSettings: brokenSettings.code,
      goneWithBrokenSettings,
    }).toEqual({
      brokenSettings: 1,
      goneWithBrokenSettings: true,
      unreadable: expect.stringContaining(
        `zambil kept the zambil-save skill: cannot read ${skill}: `,
      ),
      locked: expect.stringContaining(`zambil cannot remove ${skill}: `),
      saysRemoved: false,
      isThere: true,
    });
  });
});

describe("zambil install with an old hook name", () => {
  test("does not say that zambil never answers at a hook that it installs", async () => {
    const machine = await testMachine();
    await writeFile(
      join(machine.repo, "old.md"),
      "---\ndescription: Old.\nhooks: [SessionStart]\n---\nOld.\n",
    );
    const result = await run(installCommand, {
      config: machine.config,
      args: ["--repo", machine.repo, "--offline"],
    });
    const lines = result.stdout.split("\n");
    const installed = lines.filter((line) => line.startsWith("Installed the zambil hooks"));
    const neverAnswered = lines.filter(
      (line) => line.includes("never answers") && line.includes("SessionStart"),
    );
    expect({ installed: installed.length, neverAnswered }).toEqual({
      installed: 1,
      neverAnswered: [],
    });
  });
});

describe("zambil install --harness with an unknown name", () => {
  test("exits with exactly 2, names the harnesses and prints the usage line", async () => {
    const { config, repo } = await testMachine();
    const result = await run(installCommand, {
      config,
      args: ["--repo", repo, "--harness", "foo"],
    });
    const lines = result.stderr.split("\n");
    expect({ code: result.code, first: lines[0], usage: lines[1] }).toEqual({
      code: 2,
      first: '--harness takes claude-code or opencode or pi, not "foo".',
      usage: installCommand.usage,
    });
  });
});
