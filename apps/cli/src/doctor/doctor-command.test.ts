import { describe, expect, test } from "vite-plus/test";
import { mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from "node:fs/promises";
import type { CliConfig } from "../config.ts";
import { doctorCommand } from "./doctor-command.ts";
import { installCommand } from "../install/install-command.ts";
import { uninstallCommand } from "../install/uninstall-command.ts";
import { npmInstallCommand } from "@zambil/claude-code/npm-install-command";
import { join } from "node:path";
import { mainPath, npmPathAdvice } from "../install/link-hint.ts";
import { runChecks } from "./doctor-command.ts";
import { tmpdir } from "node:os";
import { writeTestRepo } from "@zambil/core/write-test-repo";
import { writeTestSearchFiles } from "@zambil/embed/write-test-search-files";

interface Setup {
  config: CliConfig;
  home: string;
  repo: string;
  link: string;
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
  const repo = await writeTestRepo({ "welcome.md": "---\nhooks: SessionStart\n---\nHello.\n" });
  const environment = { home, workingFolder: home, cacheHome: join(home, ".cache") };
  const config = { environment, claudeConfigFolder: claude, searchPath: [bin] };
  const args = ["--repo", repo, "--offline"];
  const code = await installCommand.run({ args, config, input, output: silent, now });
  if (code !== 0) throw new Error(`zambil install exited with ${code}`);
  const settings = join(claude, "settings.json");
  return { config, home, repo, link, settings };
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

function hookLines(stdout: string): string[] {
  const lines = stdout.split("\n");
  return lines.filter((line) => line.includes("hook") && !line.includes("on your PATH"));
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
        text: "zambil is not on your PATH. Claude Code and the agent run zambil by name.",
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
          "zambil init <new folder>   # if you moved the folder",
          "zambil init   # to create the folder again",
        ],
      },
      { level: "skip", text: "zambil check: needs the notes folder." },
      {
        level: "fail",
        text: `The zambil hooks in ${setup.settings} do not match what zambil install writes now.`,
        details: [
          `The hooks run ${setup.link}, which does not exist.`,
          `The hooks read the notes folder ${setup.repo}, which does not exist.`,
        ],
        fixes: ["zambil install"],
      },
      { level: "skip", text: "Similar notes: needs the notes folder." },
    ]);
  });

  test("reports a note that names a new hook and a missing model, and exits with 1", async () => {
    const setup = await installedSetup();
    const note =
      "---\ndescription: Quote the paths in a shell command.\nhooks: PreToolUse\n---\nQuote.\n";
    await writeFile(join(setup.repo, "shell.md"), note);
    const { code, stdout } = await doctor(setup.config);
    const lines = stdout.split("\n").filter((line) => !line.startsWith("ok "));
    const modelFolder = join(setup.home, ".cache", "zambil", "models", "multi-qa-minilm-l6-cos-v1");
    expect({ code, lines }).toEqual({
      code: 1,
      lines: [
        "zambil doctor checks your setup. It changes nothing.",
        "",
        `fail  The zambil hooks in ${setup.settings} do not match what zambil install writes now.`,
        "      PreToolUse has no zambil hook, but the note shell.md names it.",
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

  test("reports a matcher that is too wide or too narrow after a note changed, and says ok after install runs again", async () => {
    const setup = await installedSetup();
    const args = ["--repo", setup.repo, "--offline"];
    await writeFile(join(setup.repo, "shell.md"), "---\nhooks: PreToolUse\n---\nQuote.\n");
    await installCommand.run({ args, config: setup.config, input, output: silent, now });
    const shell = "---\nhooks: PreToolUse\ntools: Bash\n---\nQuote.\n";
    await writeFile(join(setup.repo, "shell.md"), shell);
    const wide = await doctor(setup.config);
    await installCommand.run({ args, config: setup.config, input, output: silent, now });
    const style = "---\nhooks: PreToolUse\ntools: [Edit, Write]\n---\nStyle.\n";
    await writeFile(join(setup.repo, "style.md"), style);
    const stale = await doctor(setup.config);
    await installCommand.run({ args, config: setup.config, input, output: silent, now });
    const fixed = await doctor(setup.config);
    expect({
      wide: hookLines(wide.stdout)[1],
      stale: hookLines(stale.stdout).slice(0, 2),
      fixed: hookLines(fixed.stdout)[0],
    }).toEqual({
      wide: "      zambil hook runs at PreToolUse for every tool, but zambil install now writes it for Bash.",
      stale: [
        `fail  The zambil hooks in ${setup.settings} do not match what zambil install writes now.`,
        "      zambil hook runs at PreToolUse for Bash, but zambil install now writes it for Bash, Edit, Write.",
      ],
      fixed: `ok    hooks for SessionStart, UserPromptSubmit, PreToolUse are wired in ${setup.settings}.`,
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
    await writeFile(join(setup.repo, "welcome.md"), "---\nhooks: SessionStart\n---\nHello.\n");
    const missing = await hooksResult();
    await install();
    const wired = await hooksResult();
    const unlinked = await hooksResult({ ...setup.config, searchPath: [] });
    await uninstallCommand.run({ args: [], config: setup.config, input, output: silent, now });
    const uninstalled = await hooksResult();
    const mismatch = `The zambil hooks in ${setup.settings} do not match what zambil install writes now.`;
    expect({ stale, none, unknown, missing, wired, unlinked }).toEqual({
      stale: {
        level: "fail",
        text: mismatch,
        details: ["zambil hook runs at SessionStart, but zambil install no longer adds it there."],
        fixes: ["zambil install"],
      },
      none: {
        level: "ok",
        text: `hooks for UserPromptSubmit are wired in ${setup.settings}.`,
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
        details: ["SessionStart has no zambil hook, but the note welcome.md names it."],
        fixes: ["zambil install"],
      },
      wired: {
        level: "ok",
        text: `hooks for UserPromptSubmit, SessionStart are wired in ${setup.settings}.`,
      },
      unlinked: {
        level: "skip",
        text: `The zambil hooks in ${setup.settings} run at UserPromptSubmit, SessionStart. zambil cannot compare them with what install writes until the problems above are fixed.`,
      },
    });
    expect(uninstalled).toEqual({
      level: "fail",
      text: `${setup.settings} has no zambil hook, so no note reaches Claude Code.`,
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
      text: `${setup.settings} has no zambil hook, so no note reaches Claude Code.`,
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
        text: "zambil is not on your PATH. Claude Code and the agent run zambil by name.",
        details: [npmPathAdvice],
        fixes: [npmInstallCommand],
      },
      hooks: {
        level: "fail",
        text: `The zambil hooks in ${setup.settings} do not match what zambil install writes now.`,
        details: [
          "The hooks run another command than zambil install writes now, for example for another Node.",
          `Now: ${oldCache}`,
          `Install writes: ${installed}`,
        ],
        fixes: ["zambil install"],
      },
    });
  });
});
