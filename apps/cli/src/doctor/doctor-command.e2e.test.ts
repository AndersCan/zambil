import { afterEach, describe, expect, test } from "vite-plus/test";
import { homedir, tmpdir } from "node:os";
import { mainPath, npmPathAdvice } from "../install/link-hint.ts";
import {
  mkdir,
  mkdtemp,
  readFile,
  readlink,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { checkZambilLink } from "./check-zambil-link.ts";
import type { CliConfig } from "../config.ts";
import { doctorCommand } from "./doctor-command.ts";
import { execFile } from "node:child_process";
import { harness } from "../harness.ts";
import { installCommand } from "../install/install-command.ts";
import { join } from "node:path";
import { npmInstallCommand } from "../install/hook-line/npm-install-command.ts";
import { quoteArgument } from "@zambil/core/quote-argument";
import { promisify } from "node:util";
import { runChecks } from "./doctor-command.ts";
import { uninstallCommand } from "../install/uninstall-command.ts";
import { writeTestRepo } from "@zambil/core/write-test-repo";
import { writeTestSearchFiles } from "@zambil/embed/write-test-search-files";
interface Setup {
  config: CliConfig;
  home: string;
  repo: string;
  link: string;
  settings: string;
}

interface OpenCodeSetup {
  config: CliConfig;
  home: string;
  repo: string;
  opencode: string;
  settings: string;
}

const silent = { write: () => {}, error: () => {} };
const input = { readAll: () => Promise.resolve("") };
const now = new Date(2026, 10, 27);

/** A home folder where zambil is linked into a folder of the `PATH` and `zambil install --offline` ran. */
async function installedSetup(): Promise<Setup> {
  const home = await mkdtemp(join(tmpdir(), "zambil-doctor-"));
  const bin = join(home, ".local", "bin");
  await mkdir(bin, { recursive: true });
  const link = join(bin, "zambil");
  await symlink(mainPath(), link);
  const claude = join(home, ".claude");
  const repo = await writeTestRepo({ "welcome.md": "---\nhooks: session-start\n---\nHello.\n" });
  const environment = { home, workingFolder: home, cacheHome: join(home, ".cache") };
  const config = { environment, variables: { CLAUDE_CONFIG_DIR: claude }, searchPath: [bin] };
  const args = ["--repo", repo, "--offline"];
  const code = await installCommand.run({ args, config, input, output: silent, now });
  if (code !== 0) throw new Error(`zambil install exited with ${code}`);
  const settings = join(claude, "settings.json");
  return { config, home, repo, link, settings };
}

/** A home folder where `zambil install --harness opencode --offline` ran, and no settings of the default harness exist. */
async function openCodeSetup(): Promise<OpenCodeSetup> {
  const home = await mkdtemp(join(tmpdir(), "zambil-doctor-opencode-"));
  const bin = join(home, ".local", "bin");
  await mkdir(bin, { recursive: true });
  await symlink(mainPath(), join(bin, "zambil"));
  const repo = await writeTestRepo({ "welcome.md": "---\nhooks: session-start\n---\nHello.\n" });
  const environment = { home, workingFolder: home, cacheHome: join(home, ".cache") };
  const opencode = join(home, "opencode");
  const config = { environment, variables: { OPENCODE_CONFIG_DIR: opencode }, searchPath: [bin] };
  const args = ["--repo", repo, "--offline", "--harness", "opencode"];
  const code = await installCommand.run({ args, config, input, output: silent, now });
  if (code !== 0) throw new Error(`zambil install --harness opencode exited with ${code}`);
  return { config, home, repo, opencode, settings: join(opencode, "zambil.json") };
}

async function doctor(config: CliConfig) {
  const printed = { stdout: "", stderr: "" };
  const output = {
    write: (text: string) => {
      printed.stdout += text;
    },
    error: (text: string) => {
      printed.stderr += text;
    },
  };
  const code = await doctorCommand.run({ args: [], config, input, output, now });
  return { code, ...printed };
}

/** The lines about similar notes, and the lines under a failed check. */
function similarLines(stdout: string): string[] {
  return stdout.split("\n").filter((line) => line.includes("index") || line.startsWith("      "));
}

describe("zambil doctor", () => {
  test("finds nothing to fix right after zambil install, and exits with 0", async () => {
    const setup = await installedSetup();
    const results = await runChecks(setup.config, { repoFlag: undefined, nodeVersion: "24.1.0" });
    const { code, stdout } = await doctor(setup.config);
    expect({
      levels: results.map((result) => result.level),
      code,
      last: stdout.trimEnd().split("\n").at(-1),
    }).toEqual({
      levels: ["ok", "ok", "ok", "ok", "ok", "ok", "ok"],
      code: 0,
      last: "Nothing to fix.",
    });
  });

  test("reports a moved notes folder and a removed zambil, each with the command that fixes it", async () => {
    const setup = await installedSetup();
    await rename(setup.repo, `${setup.repo}-moved`);
    await rm(setup.link);
    await symlink("/gone/zambil/dist/main.js", setup.link);
    const results = await runChecks(setup.config, { repoFlag: undefined, nodeVersion: "22.1.0" });
    const configPath = join(setup.home, ".config", "zambil", "config.json");
    expect(results.filter((result) => result.level !== "ok")).toEqual([
      {
        level: "fail",
        text: "Node 22.1.0 is too old. zambil needs Node 24 or later.",
        fixes: ["Install Node 24 or later from https://nodejs.org, then run: zambil install"],
      },
      {
        level: "fail",
        text: `zambil is not on your PATH. ${harness.name} and the agent run zambil by name.`,
        details: [npmPathAdvice],
        fixes: [npmInstallCommand],
      },
      {
        level: "fail",
        text: `The configuration repo ${setup.repo} does not exist.`,
        details: [
          `The path comes from "repo": ${JSON.stringify(setup.repo)} in ${configPath}.`,
          "Fix the path in that file, or run `zambil init` to set up zambil.",
        ],
        fixes: [
          'zambil init "${NEW_FOLDER:?set NEW_FOLDER to the new folder first}"   # if you moved the folder',
          "zambil init   # to start over with a new, empty folder there",
        ],
      },
      { level: "skip", text: "zambil check: needs the notes folder." },
      {
        level: "fail",
        text: `The zambil hooks for Claude Code in ${setup.settings} do not match what zambil install writes now.`,
        details: [
          `The hooks run ${setup.link}, which does not exist.`,
          `The hooks read the notes folder ${setup.repo}, which does not exist.`,
        ],
        fixes: ["zambil install"],
      },
      { level: "skip", text: "Similar notes: needs the notes folder." },
    ]);
  });

  test("does not offer zambil init as a start-over when the configured notes path is a file", async () => {
    const setup = await installedSetup();
    await rm(setup.repo, { recursive: true });
    await writeFile(setup.repo, "not a folder\n");
    const results = await runChecks(setup.config, { repoFlag: undefined, nodeVersion: "24.1.0" });
    const notes = results.find((result) => result.text.includes("is not a folder"));
    const configPath = join(setup.home, ".config", "zambil", "config.json");
    const quoted = quoteArgument(setup.repo);
    expect(notes).toEqual({
      level: "fail",
      text: `The configuration repo ${setup.repo} is not a folder.`,
      details: [
        `The path comes from "repo": ${JSON.stringify(setup.repo)} in ${configPath}.`,
        "Fix the path in that file, or run `zambil init` to set up zambil.",
      ],
      fixes: [
        'zambil init "${NEW_FOLDER:?set NEW_FOLDER to the new folder first}"   # if you moved the folder',
        `mv ${quoted} ${quoteArgument(`${setup.repo}.mine`)}   # move the file out of the way, then run zambil init to start over`,
      ],
    });
  });

  test("moves a file that is not a folder to a free name, without overwriting an earlier backup", async () => {
    const setup = await installedSetup();
    await rm(setup.repo, { recursive: true });
    await writeFile(setup.repo, "not a folder\n");
    await writeFile(`${setup.repo}.mine`, "older backup\n");
    const results = await runChecks(setup.config, { repoFlag: undefined, nodeVersion: "24.1.0" });
    const notes = results.find((result) => result.text.includes("is not a folder"));
    const quoted = quoteArgument(setup.repo);
    expect(notes).toMatchObject({
      fixes: [
        'zambil init "${NEW_FOLDER:?set NEW_FOLDER to the new folder first}"   # if you moved the folder',
        `mv ${quoted} ${quoteArgument(`${setup.repo}.mine.1`)}   # move the file out of the way, then run zambil init to start over`,
      ],
    });
    expect(await readFile(`${setup.repo}.mine`, "utf8")).toBe("older backup\n");
  });

  test("reports a note that names a new hook and a missing model, and exits with 1", async () => {
    const setup = await installedSetup();
    const note = "---\ndescription: Shell.\nhooks: subagent-start\n---\nQuote.\n";
    await writeFile(join(setup.repo, "shell.md"), note);
    const { code, stdout } = await doctor(setup.config);
    const lines = stdout.split("\n").filter((line) => !line.startsWith("ok "));
    const modelFolder = join(setup.home, ".cache", "zambil", "models", "multi-qa-minilm-l6-cos-v1");
    expect({ code, lines }).toEqual({
      code: 1,
      lines: [
        "zambil doctor checks your setup. It changes nothing.",
        "",
        `fail  The zambil hooks for Claude Code in ${setup.settings} do not match what zambil install writes now.`,
        "      subagent-start has no zambil hook, but the note shell.md names it.",
        "      Fix: zambil install",
        expect.stringMatching(
          `^fail  The model for similar notes is not in ${modelFolder}/\\w+, so the hook adds no similar notes\\.$`,
        ),
        "      Fix: zambil index   # downloads about 23 MB",
        "",
        "2 problems to fix. Fix them from the top down, because a later problem can come from an earlier one. Then run zambil doctor again.",
        "",
      ],
    });
  });

  test("needs only the prompt hook when no note names one, fails once a note does, and says ok after install", async () => {
    const setup = await installedSetup();
    const args = ["--repo", setup.repo, "--offline"];
    function install() {
      return installCommand.run({ args, config: setup.config, input, output: silent, now });
    }
    async function hooksResult(config = setup.config) {
      const results = await runChecks(config, { repoFlag: undefined, nodeVersion: "24.1.0" });
      return results[5];
    }
    await writeFile(join(setup.repo, "welcome.md"), "Hello.\n");
    const stale = await hooksResult();
    await install();
    const none = await hooksResult();
    await rename(setup.repo, `${setup.repo}-moved`);
    const unknown = await hooksResult();
    await rename(`${setup.repo}-moved`, setup.repo);
    await writeFile(join(setup.repo, "welcome.md"), "---\nhooks: session-start\n---\nHello.\n");
    const missing = await hooksResult();
    await install();
    const wired = await hooksResult();
    const unlinked = await hooksResult({ ...setup.config, searchPath: [] });
    await uninstallCommand.run({ args: [], config: setup.config, input, output: silent, now });
    const uninstalled = await hooksResult();
    const mismatch = `The zambil hooks for Claude Code in ${setup.settings} do not match what zambil install writes now.`;
    expect({ stale, none, unknown, missing, wired, unlinked }).toEqual({
      stale: {
        level: "fail",
        text: mismatch,
        details: ["zambil hook runs at session-start, but zambil install no longer adds it there."],
        fixes: ["zambil install"],
      },
      none: {
        level: "ok",
        text: `${harness.name} hooks for prompt are wired in ${setup.settings}.`,
      },
      unknown: {
        level: "fail",
        text: mismatch,
        details: [`The hooks read the notes folder ${setup.repo}, which does not exist.`],
        fixes: ["zambil install"],
      },
      missing: {
        level: "fail",
        text: mismatch,
        details: ["session-start has no zambil hook, but the note welcome.md names it."],
        fixes: ["zambil install"],
      },
      wired: {
        level: "ok",
        text: `${harness.name} hooks for prompt, session-start are wired in ${setup.settings}.`,
      },
      unlinked: {
        level: "skip",
        text: `The zambil hooks in ${setup.settings} run at prompt, session-start. zambil cannot compare them with what install writes until the problems above are fixed.`,
      },
    });
    expect(uninstalled).toEqual({
      level: "fail",
      text: `${setup.settings} has no zambil hook, so no note reaches ${harness.name}.`,
      fixes: ["zambil install"],
    });
  });

  test("fails the hooks check with no zambil hook, even when the notes folder is gone", async () => {
    const setup = await installedSetup();
    await uninstallCommand.run({ args: [], config: setup.config, input, output: silent, now });
    await rename(setup.repo, `${setup.repo}-moved`);
    const [, , , , , hooks] = await runChecks(setup.config, {
      repoFlag: undefined,
      nodeVersion: "24.1.0",
    });
    await rename(`${setup.repo}-moved`, setup.repo);
    expect(hooks).toEqual({
      level: "fail",
      text: `${setup.settings} has no zambil hook, so no note reaches ${harness.name}.`,
      fixes: ["zambil install"],
    });
  });

  test("reports the descriptions that the index lacks, and says ok once they are all in it", async () => {
    const setup = await installedSetup();
    await writeFile(
      join(setup.repo, "card.md"),
      "---\ndescription: Pay with a card.\n---\nCard.\n",
    );
    const written = await writeTestSearchFiles(setup.config.environment, {
      root: setup.repo,
      texts: ["Pay with a card.", "card"],
    });
    if (!written.ok) throw new Error(written.error);
    const indexed = await doctor(setup.config);
    await writeFile(join(setup.repo, "ship.md"), "---\ndescription: Ship an order.\n---\nShip.\n");
    const stale = await doctor(setup.config);
    expect({
      indexed: { code: indexed.code, lines: similarLines(indexed.stdout) },
      stale: { code: stale.code, lines: similarLines(stale.stdout) },
    }).toEqual({
      indexed: {
        code: 0,
        lines: [
          "ok    The model and the index for similar notes are ready: 2 descriptions, triggers and names.",
        ],
      },
      stale: {
        code: 1,
        lines: [
          `fail  2 of 4 descriptions, triggers and names are not in the index ${written.value}.`,
          "      The hook embeds them on each prompt, which makes it slower.",
          "      Fix: zambil index",
        ],
      },
    });
  });

  test("checks the OpenCode hooks and the plugin, and leaves out the default harness check when only OpenCode is set up", async () => {
    const setup = await openCodeSetup();
    const results = await runChecks(setup.config, { repoFlag: undefined, nodeVersion: "24.1.0" });
    const hooks = results.find((result) => result.text.includes(setup.settings));
    expect({ count: results.length, levels: results.map((result) => result.level), hooks }).toEqual(
      {
        count: 7,
        levels: Array(7).fill("ok"),
        hooks: {
          level: "ok",
          text: `OpenCode hooks for session-start, prompt are wired in ${setup.settings}.`,
        },
      },
    );
  });

  test("leaves out the OpenCode check when its folder cannot be read and zambil never wrote there", async () => {
    const setup = await installedSetup();
    const notAFolder = join(setup.home, "opencode-file");
    await writeFile(notAFolder, "not a folder");
    const variables = { ...setup.config.variables, OPENCODE_CONFIG_DIR: notAFolder };
    const results = await runChecks(
      { ...setup.config, variables },
      { repoFlag: undefined, nodeVersion: "24.1.0" },
    );
    const mentions = results.filter((result) => result.text.includes(notAFolder));
    expect({
      mentions,
      defaultChecked: results.some((r) => r.text.includes(setup.settings)),
    }).toEqual({
      mentions: [],
      defaultChecked: true,
    });
  });

  test("reports a missing, edited or foreign OpenCode plugin, each with the OpenCode install command", async () => {
    const setup = await openCodeSetup();
    const plugin = join(setup.opencode, "plugins", "zambil.ts");
    const text = await readFile(plugin, "utf8");
    const mismatch = `The zambil hooks for OpenCode in ${setup.settings} are the ones zambil install writes, but the files that run them are not.`;
    const missingMismatch = `The zambil hooks for OpenCode in ${setup.settings} are the ones zambil install writes, but the plugin cannot run them.`;
    const fix = "zambil install --harness opencode";
    async function hooksResult() {
      const results = await runChecks(setup.config, { repoFlag: undefined, nodeVersion: "24.1.0" });
      return results.find((result) => result.text.includes(setup.settings));
    }
    await rm(plugin);
    const missing = await hooksResult();
    await writeFile(plugin, `${text}\n// edited by hand\n`);
    const edited = await hooksResult();
    await writeFile(plugin, "export const ZambilPlugin = async () => ({});\n");
    const foreign = await hooksResult();
    await writeFile(plugin, text);
    const restored = await hooksResult();
    expect({ missing, edited, foreign, restored }).toEqual({
      missing: {
        level: "fail",
        text: missingMismatch,
        details: [`The OpenCode plugin ${plugin} is missing, so OpenCode runs no zambil hook.`],
        fixes: [fix],
      },
      edited: {
        level: "fail",
        text: mismatch,
        details: [
          `The OpenCode plugin ${plugin} differs from the one that zambil install writes now.`,
        ],
        fixes: [fix],
      },
      foreign: {
        level: "fail",
        text: mismatch,
        details: [`${plugin} is not a plugin that zambil wrote, so zambil does not run it.`],
        fixes: [`mv ${plugin} ${plugin}.mine   # keep your plugin under another name`, fix],
      },
      restored: {
        level: "ok",
        text: `OpenCode hooks for session-start, prompt are wired in ${setup.settings}.`,
      },
    });
  });

  test("keeps the default harness check beside the OpenCode check when both have zambil hooks", async () => {
    const setup = await installedSetup();
    const opencode = join(setup.home, "opencode");
    const args = ["--repo", setup.repo, "--offline", "--harness", "opencode"];
    const config = { ...setup.config, variables: { OPENCODE_CONFIG_DIR: opencode } };
    await installCommand.run({ args, config, input, output: silent, now });
    const results = await runChecks(config, { repoFlag: undefined, nodeVersion: "24.1.0" });
    expect({
      count: results.length,
      claude: results.find((result) => result.text.includes(setup.settings))?.level,
      openCode: results.find((result) => result.text.includes(join(opencode, "zambil.json")))
        ?.level,
    }).toEqual({ count: 8, claude: "ok", openCode: "ok" });
  });

  test("keeps the default harness check when its settings cannot be read, so it says why", async () => {
    const setup = await openCodeSetup();
    const claude = join(setup.home, ".claude", "settings.json");
    await mkdir(join(setup.home, ".claude"), { recursive: true });
    await writeFile(claude, "{ not json");
    const results = await runChecks(setup.config, { repoFlag: undefined, nodeVersion: "24.1.0" });
    const found = results.find((result) => result.text.includes(claude));
    const prefix = `zambil cannot read the ${harness.name} settings ${claude}: it is not valid JSON:`;
    expect({ level: found?.level, startsWith: found?.text.startsWith(prefix) }).toEqual({
      level: "fail",
      startsWith: true,
    });
  });

  test("gives the install command when zambil is off the PATH, and explains a hook command that changed", async () => {
    const setup = await installedSetup();
    const withoutBin = await runChecks(
      { ...setup.config, searchPath: [] },
      { repoFlag: undefined, nodeVersion: "24.1.0" },
    );
    const text = await readFile(setup.settings, "utf8");
    const installed = JSON.parse(text).hooks.SessionStart[0].hooks[0].command;
    const oldCache = installed.replace("node-compile-cache", "old-cache");
    const jsonText = JSON.stringify(installed).slice(1, -1);
    const oldJsonText = JSON.stringify(oldCache).slice(1, -1);
    await writeFile(setup.settings, text.replaceAll(jsonText, oldJsonText));
    const changed = await runChecks(setup.config, { repoFlag: undefined, nodeVersion: "24.1.0" });
    expect({ link: withoutBin[1], hooks: changed[5] }).toEqual({
      link: {
        level: "fail",
        text: `zambil is not on your PATH. ${harness.name} and the agent run zambil by name.`,
        details: [npmPathAdvice],
        fixes: [npmInstallCommand],
      },
      hooks: {
        level: "fail",
        text: `The zambil hooks for Claude Code in ${setup.settings} do not match what zambil install writes now.`,
        details: [
          "The hooks run another command than zambil install writes now, for example for another Node.",
          `Now: ${oldCache}`,
          `Install writes: ${installed}`,
        ],
        fixes: ["zambil install"],
      },
    });
  });

  test("reports a plugin that cannot be read, with the OpenCode install command", async () => {
    const setup = await openCodeSetup();
    const plugin = join(setup.opencode, "plugins", "zambil.ts");
    await rm(plugin);
    await mkdir(plugin);
    const results = await runChecks(setup.config, { repoFlag: undefined, nodeVersion: "24.1.0" });
    const hooks = results.find((result) => result.text.includes(setup.settings));
    expect(hooks).toEqual({
      level: "fail",
      text: `The zambil hooks for OpenCode in ${setup.settings} are the ones zambil install writes, but the files that run them are not.`,
      details: [expect.stringMatching(`^The OpenCode plugin ${plugin} cannot be read: `)],
      fixes: ["zambil install --harness opencode"],
    });
  });

  test("reports OpenCode settings that cannot be read, and says why", async () => {
    const setup = await openCodeSetup();
    await writeFile(setup.settings, "{ not json");
    const results = await runChecks(setup.config, { repoFlag: undefined, nodeVersion: "24.1.0" });
    const hooks = results.find((result) => result.text.includes(setup.settings));
    expect(hooks).toEqual({
      level: "fail",
      text: expect.stringMatching(
        `^zambil cannot read the OpenCode settings ${setup.settings}: it is not valid JSON:`,
      ),
    });
  });

  test("reports OpenCode settings with no zambil hook, with the OpenCode install command", async () => {
    const setup = await openCodeSetup();
    await writeFile(setup.settings, "{}");
    const results = await runChecks(setup.config, { repoFlag: undefined, nodeVersion: "24.1.0" });
    const hooks = results.find((result) => result.text.includes(setup.settings));
    expect(hooks).toEqual({
      level: "fail",
      text: `${setup.settings} has no zambil hook, so no note reaches OpenCode.`,
      fixes: ["zambil install --harness opencode"],
    });
  });

  test("reports a foreign OpenCode plugin too, when the settings hold no zambil hook", async () => {
    const setup = await openCodeSetup();
    const plugin = join(setup.opencode, "plugins", "zambil.ts");
    await writeFile(setup.settings, "{}");
    await writeFile(plugin, "export const mine = 1;\n");
    const results = await runChecks(setup.config, { repoFlag: undefined, nodeVersion: "24.1.0" });
    const hooks = results.find((result) => result.text.includes(setup.settings));
    expect(hooks).toEqual({
      level: "fail",
      text: `${setup.settings} has no zambil hook, so no note reaches OpenCode.`,
      details: [`${plugin} is not a plugin that zambil wrote, so zambil does not run it.`],
      fixes: [
        `mv ${plugin} ${plugin}.mine   # keep your plugin under another name`,
        "zambil install --harness opencode",
      ],
    });
  });

  test("keeps an earlier plugin backup when the fix moves a foreign plugin aside, under a free name", async () => {
    const setup = await openCodeSetup();
    const plugin = join(setup.opencode, "plugins", "zambil.ts");
    const backup = `${plugin}.mine`;
    await writeFile(setup.settings, "{}");
    await writeFile(plugin, "user plugin v2\n");
    await writeFile(backup, "older user backup\n");
    const results = await runChecks(setup.config, { repoFlag: undefined, nodeVersion: "24.1.0" });
    const hooks = results.find((result) => result.text.includes(setup.settings));
    expect(hooks).toEqual({
      level: "fail",
      text: `${setup.settings} has no zambil hook, so no note reaches OpenCode.`,
      details: [`${plugin} is not a plugin that zambil wrote, so zambil does not run it.`],
      fixes: [
        `mv ${plugin} ${backup}.1   # keep your plugin under another name`,
        "zambil install --harness opencode",
      ],
    });
  });

  test("checks OpenCode when only its plugin is left", async () => {
    const setup = await openCodeSetup();
    await rm(setup.settings);
    const results = await runChecks(setup.config, { repoFlag: undefined, nodeVersion: "24.1.0" });
    const hooks = results.find((result) => result.text.includes(setup.settings));
    expect({ count: results.length, hooks }).toEqual({
      count: 7,
      hooks: {
        level: "fail",
        text: `${setup.settings} has no zambil hook, so no note reaches OpenCode.`,
        fixes: ["zambil install --harness opencode"],
      },
    });
  });

  test("keeps the default harness check, with its reason, when its settings hold malformed hooks", async () => {
    const setup = await openCodeSetup();
    const claude = join(setup.home, ".claude", "settings.json");
    await mkdir(join(setup.home, ".claude"), { recursive: true });
    await writeFile(claude, '{"hooks": 5}');
    const results = await runChecks(setup.config, { repoFlag: undefined, nodeVersion: "24.1.0" });
    const hooks = results.find((result) => result.text.includes(claude));
    expect({ count: results.length, level: hooks?.level }).toEqual({ count: 8, level: "fail" });
  });
});

describe("checkZambilLink when the zambil on the PATH runs another program", () => {
  const run = promisify(execFile);
  const linkDir = join(homedir(), ".local", "bin");

  const scratch: string[] = [];
  afterEach(async () => {
    await Promise.all(
      scratch.splice(0).map((folder) => rm(folder, { recursive: true, force: true })),
    );
  });

  async function scratchFolder(prefix: string): Promise<string> {
    const folder = await mkdtemp(join(tmpdir(), prefix));
    scratch.push(folder);
    return folder;
  }

  /** A folder with a zambil that runs another program, as a launcher script of pnpm does. */
  async function otherZambil(): Promise<{ folder: string; zambilPath: string }> {
    const folder = await scratchFolder("zambil-other-");
    const zambilPath = join(folder, "zambil");
    await writeFile(zambilPath, "#!/bin/sh\n# cmd-shim-target=/elsewhere/zambil/dist/main.js\n");
    return { folder, zambilPath };
  }

  test("gives fixes that link this zambil into ~/.local/bin and put that folder first on the PATH", async () => {
    const { folder, zambilPath } = await otherZambil();
    const result = await checkZambilLink(zambilPath, {
      searchPath: [folder, "/usr/bin"],
      home: homedir(),
    });
    expect(result).toEqual({
      level: "warn",
      text: `zambil on your PATH is ${zambilPath}, which runs /elsewhere/zambil/dist/main.js, not this zambil ${mainPath()}.`,
      details: ["The hooks run the zambil on your PATH."],
      fixes: [
        `mkdir -p ~/.local/bin && ln -sf ${mainPath()} ~/.local/bin/zambil`,
        'export PATH="$HOME/.local/bin:$PATH"',
      ],
    });
  });

  test("the printed fixes make the link and it is the zambil the shell finds", async () => {
    const { folder, zambilPath } = await otherZambil();
    const home = await scratchFolder("zambil-home-");
    const result = await checkZambilLink(zambilPath, {
      searchPath: [folder, "/usr/bin", "/bin"],
      home: homedir(),
    });
    const script = [...(result.fixes ?? []), "command -v zambil"].join(" && ");
    const { stdout } = await run("sh", ["-c", script], {
      env: { HOME: home, PATH: `${folder}:/usr/bin:/bin` },
    });
    expect(stdout.trim()).toBe(join(home, ".local", "bin", "zambil"));
    expect(await readlink(join(home, ".local", "bin", "zambil"))).toBe(mainPath());
  });

  test("gives only the link when ~/.local/bin is already on the PATH before the other zambil", async () => {
    const { folder, zambilPath } = await otherZambil();
    const result = await checkZambilLink(zambilPath, {
      searchPath: [linkDir, folder],
      home: homedir(),
    });
    expect(result.fixes).toEqual([
      `mkdir -p ~/.local/bin && ln -sf ${mainPath()} ~/.local/bin/zambil`,
    ]);
  });

  test("gives the link when the other zambil is an old link in ~/.local/bin itself", async () => {
    const home = await scratchFolder("zambil-home-");
    const folder = join(home, ".local", "bin");
    await mkdir(folder, { recursive: true });
    const zambilPath = join(folder, "zambil");
    await writeFile(zambilPath, "#!/bin/sh\n# cmd-shim-target=/elsewhere/zambil/dist/main.js\n");
    const result = await checkZambilLink(zambilPath, { searchPath: [folder, "/usr/bin"], home });
    expect(result.fixes).toEqual([
      `mkdir -p ~/.local/bin && ln -sf ${mainPath()} ~/.local/bin/zambil`,
    ]);
  });

  test("says to remove the other zambil when it comes first on the PATH", async () => {
    const { folder, zambilPath } = await otherZambil();
    const result = await checkZambilLink(zambilPath, {
      searchPath: [folder, linkDir],
      home: homedir(),
    });
    expect(result.details).toEqual([
      "The hooks run the zambil on your PATH.",
      `Remove ${zambilPath}, which comes first on your PATH.`,
    ]);
    expect(result.fixes).toBeUndefined();
  });
});
