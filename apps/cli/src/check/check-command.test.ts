import { describe, expect, test } from "vite-plus/test";
import { homedir, tmpdir } from "node:os";
import { mkdir, mkdtemp, rm, symlink } from "node:fs/promises";
import { checkCommand } from "./check-command.ts";
import type { CliConfig } from "../config.ts";
import { harness } from "../harness.ts";
import { installCommand } from "../install/install-command.ts";
import { mainPath } from "../install/link-hint.ts";
import { join } from "node:path";
import { writeTestRepo } from "@zambil/core/write-test-repo";

describe("checkCommand", () => {
  test("prints each problem with its path and exits with 1 when one is an error", async () => {
    const root = await writeTestRepo({
      "ops/deploy.md": "---\ndescription: Deploy.\n---\n",
      "skills/deploy/SKILL.md": "---\nname: deploy\n---\n",
    });
    const printed: string[] = [];
    const output = {
      write: (text: string) => printed.push(text),
      error: (text: string) => printed.push(text),
    };
    const environment = { home: "/home/ada", workingFolder: "/" };
    const code = await checkCommand.run({
      args: ["--repo", root],
      config: { environment },
      input: { readAll: () => Promise.resolve("") },
      output,
      now: new Date(),
    });
    expect({ code, printed: printed.join("") }).toEqual({
      code: 1,
      printed: [
        'ops/deploy.md: error: the name "deploy" is used by 2 notes: ops/deploy.md, skills/deploy/SKILL.md',
        "skills/deploy/SKILL.md: warning: a skill needs a `description`, so that the agent knows when to load it",
        "1 error and 1 warning in 2 notes.",
        "",
      ].join("\n"),
    });
  });

  test("reports a hook name that zambil never answers, and gives the zambil name for a harness name", async () => {
    const root = await writeTestRepo({
      "alerts.md": "---\nhooks: [Stop, session-start]\n---\n",
      "typo.md": "---\nhooks: SessionStart\n---\n",
    });
    const printed: string[] = [];
    const output = {
      write: (text: string) => printed.push(text),
      error: (text: string) => printed.push(text),
    };
    const environment = { home: "/home/ada", workingFolder: "/" };
    const code = await checkCommand.run({
      args: ["--repo", root],
      config: { environment },
      input: { readAll: () => Promise.resolve("") },
      output,
      now: new Date(),
    });
    expect({ code, printed: printed.join("") }).toEqual({
      code: 1,
      printed: [
        'alerts.md: error: `hooks` names "Stop", but zambil has no such hook. Its hooks are session-start, prompt, subagent-start',
        `typo.md: error: \`hooks\` names "SessionStart", the ${harness.name} name. Write "session-start"`,
        "2 errors and 0 warnings in 2 notes.",
        "",
      ].join("\n"),
    });
  });

  test("reports a hook name that is an Object.prototype key", async () => {
    const root = await writeTestRepo({ "proto.md": "---\nhooks: [toString]\n---\n" });
    const printed: string[] = [];
    const output = {
      write: (text: string) => printed.push(text),
      error: (text: string) => printed.push(text),
    };
    const code = await checkCommand.run({
      args: ["--repo", root],
      config: { environment: { home: "/home/ada", workingFolder: "/" } },
      input: { readAll: () => Promise.resolve("") },
      output,
      now: new Date(),
    });
    expect({ code, printed: printed.join("") }).toEqual({
      code: 1,
      printed: expect.stringContaining(
        'proto.md: error: `hooks` names "toString", but zambil has no such hook.',
      ),
    });
  });

  test("checks the hook names against the harness that --harness names", async () => {
    const root = await writeTestRepo({ "typo.md": "---\nhooks: SessionStart\n---\n" });
    const printed: string[] = [];
    const output = {
      write: (text: string) => printed.push(text),
      error: (text: string) => printed.push(text),
    };
    const code = await checkCommand.run({
      args: ["--repo", root, "--harness", "opencode"],
      config: { environment: { home: "/home/ada", workingFolder: "/" } },
      input: { readAll: () => Promise.resolve("") },
      output,
      now: new Date(),
    });
    const settings = "/home/ada/.config/opencode/zambil.json";
    const plugin = "/home/ada/.config/opencode/plugins/zambil.ts";
    expect({ code, printed: printed.join("") }).toEqual({
      code: 1,
      printed: [
        `${settings}: warning: ${settings} has no zambil hook, so no note reaches OpenCode.`,
        `${settings}: warning: The OpenCode plugin ${plugin} is missing, so OpenCode runs no zambil hook.`,
        'typo.md: error: `hooks` names "SessionStart", but zambil has no such hook. Its hooks are session-start, prompt, subagent-start',
        "1 error and 2 warnings in 1 note.",
        "",
      ].join("\n"),
    });
  });

  test("exits with 2 and names the harnesses for an unknown --harness", async () => {
    const root = await writeTestRepo({ "alerts.md": "---\nhooks: [prompt]\n---\n" });
    const stderr: string[] = [];
    const code = await checkCommand.run({
      args: ["--repo", root, "--harness", "foo"],
      config: { environment: { home: "/home/ada", workingFolder: "/" } },
      input: { readAll: () => Promise.resolve("") },
      output: { write: () => undefined, error: (text: string) => stderr.push(text) },
      now: new Date(),
    });
    expect({ code, lines: stderr.join("").split("\n") }).toEqual({
      code: 2,
      lines: ['--harness takes claude-code or opencode or pi, not "foo".', checkCommand.usage, ""],
    });
  });

  test("with --duplicates and no model in the cache, prints one notice and exits as without the flag", async () => {
    const root = await writeTestRepo({
      "ops/deploy.md": "---\ndescription: Deploy.\n---\n",
      "ops/ship.md": "---\ndescription: Deploy.\n---\n",
    });
    const printed: string[] = [];
    const output = {
      write: (text: string) => printed.push(text),
      error: (text: string) => printed.push(text),
    };
    const environment = { home: "/home/ada-no-model", workingFolder: "/" };
    const code = await checkCommand.run({
      args: ["--repo", root, "--duplicates"],
      config: { environment },
      input: { readAll: () => Promise.resolve("") },
      output,
      now: new Date(),
    });
    expect({ code, printed: printed.join("") }).toEqual({
      code: 0,
      printed: [
        "2 notes, no problems.",
        "The model for similar notes is not ready, so duplicates were not checked. Run `zambil index` first.",
        "",
      ].join("\n"),
    });
  });

  test("with --duplicates and the model in the cache, warns once about a pair of notes with the same description", async () => {
    const root = await writeTestRepo({
      "ops/deploy.md": "---\ndescription: Deploy the service to production.\n---\n",
      "ops/ship.md": "---\ndescription: Deploy the service to production.\n---\n",
    });
    const home = await mkdtemp(join(tmpdir(), "zambil-check-home-"));
    const cache = join(home, "cache", "zambil");
    await mkdir(cache, { recursive: true });
    await symlink(join(homedir(), ".cache", "zambil", "models"), join(cache, "models"));
    const printed: string[] = [];
    const output = {
      write: (text: string) => printed.push(text),
      error: (text: string) => printed.push(text),
    };
    const environment = { home, workingFolder: home, cacheHome: join(home, "cache") };
    const code = await checkCommand.run({
      args: ["--repo", root, "--duplicates"],
      config: { environment },
      input: { readAll: () => Promise.resolve("") },
      output,
      now: new Date(),
    });
    expect({ code, printed: printed.join("") }).toEqual({
      code: 0,
      printed: [
        "ops/deploy.md: warning: deploy and ship have near-identical descriptions (1.00). Merge them or make each description say what is different.",
        "0 errors and 1 warning in 2 notes.",
        "",
      ].join("\n"),
    });
  });
});

const silentOutput = { write: () => {}, error: () => {} };
const quietInput = { readAll: () => Promise.resolve("") };
const checkDate = new Date(2026, 11, 10);

/** A home folder where `zambil install --harness opencode --offline` ran, with zambil linked on the PATH. */
async function openCodeHome(): Promise<{
  config: CliConfig;
  repo: string;
  bin: string;
  opencode: string;
}> {
  const home = await mkdtemp(join(tmpdir(), "zambil-check-opencode-"));
  const bin = join(home, ".local", "bin");
  await mkdir(bin, { recursive: true });
  await symlink(mainPath(), join(bin, "zambil"));
  const repo = await writeTestRepo({ "welcome.md": "---\nhooks: session-start\n---\nHello.\n" });
  const environment = { home, workingFolder: home, cacheHome: join(home, ".cache") };
  const opencode = join(home, "opencode");
  const variables = { OPENCODE_CONFIG_DIR: opencode };
  const config: CliConfig = { environment, variables, searchPath: [bin] };
  const args = ["--repo", repo, "--offline", "--harness", "opencode"];
  const code = await installCommand.run({
    args,
    config,
    input: quietInput,
    output: silentOutput,
    now: checkDate,
  });
  if (code !== 0) throw new Error(`zambil install --harness opencode exited with ${code}`);
  return { config, repo, bin, opencode };
}

interface CheckWithOptions {
  args: string[];
}

async function checkWith(
  config: CliConfig,
  options: CheckWithOptions,
): Promise<{ code: number; printed: string }> {
  const printed: string[] = [];
  const output = {
    write: (text: string) => printed.push(text),
    error: (text: string) => printed.push(text),
  };
  const code = await checkCommand.run({
    args: options.args,
    config,
    input: quietInput,
    output,
    now: checkDate,
  });
  return { code, printed: printed.join("") };
}

describe("checkCommand with --harness opencode", () => {
  test("prints no warning when the OpenCode hooks, plugin and zambil command are in place", async () => {
    const setup = await openCodeHome();
    const result = await checkWith(setup.config, {
      args: ["--repo", setup.repo, "--harness", "opencode"],
    });
    expect(result).toEqual({ code: 0, printed: "1 note, no problems.\n" });
  });

  test("warns when the OpenCode plugin is missing, so the hook cannot run", async () => {
    const setup = await openCodeHome();
    const plugin = join(setup.opencode, "plugins", "zambil.ts");
    await rm(plugin);
    const result = await checkWith(setup.config, {
      args: ["--repo", setup.repo, "--harness", "opencode"],
    });
    const settings = join(setup.opencode, "zambil.json");
    expect(result).toEqual({
      code: 0,
      printed: [
        `${settings}: warning: The zambil hooks for OpenCode in ${settings} are the ones zambil install writes, but the files that run them are not.`,
        `${settings}: warning: The OpenCode plugin ${plugin} is missing, so OpenCode runs no zambil hook.`,
        "0 errors and 2 warnings in 1 note.",
        "",
      ].join("\n"),
    });
  });

  test("lists the hook problem and the plugin problem together when both are present", async () => {
    const setup = await openCodeHome();
    const plugin = join(setup.opencode, "plugins", "zambil.ts");
    await rm(plugin);
    await rm(join(setup.bin, "zambil"));
    const result = await checkWith(setup.config, {
      args: ["--repo", setup.repo, "--harness", "opencode"],
    });
    const settings = join(setup.opencode, "zambil.json");
    expect(result.printed).toBe(
      [
        `${settings}: warning: The zambil hooks for OpenCode in ${settings} do not match what zambil install writes now.`,
        `${settings}: warning: The hooks run ${join(setup.bin, "zambil")}, which does not exist.`,
        `${settings}: warning: The OpenCode plugin ${plugin} is missing, so OpenCode runs no zambil hook.`,
        "0 errors and 3 warnings in 1 note.",
        "",
      ].join("\n"),
    );
  });

  test("warns when the zambil command that the hooks run is gone", async () => {
    const setup = await openCodeHome();
    await rm(join(setup.bin, "zambil"));
    const result = await checkWith(setup.config, {
      args: ["--repo", setup.repo, "--harness", "opencode"],
    });
    expect(result).toEqual({
      code: 0,
      printed: expect.stringContaining("warning: The hooks run"),
    });
  });

  test("gives no OpenCode warning when the default harness is checked", async () => {
    const setup = await openCodeHome();
    await rm(join(setup.opencode, "plugins", "zambil.ts"));
    const result = await checkWith(setup.config, { args: ["--repo", setup.repo] });
    expect(result).toEqual({ code: 0, printed: "1 note, no problems.\n" });
  });
});
