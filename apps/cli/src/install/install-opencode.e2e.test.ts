import { chmod, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { describe, expect, test } from "vite-plus/test";
import type { CliConfig } from "../config.ts";
import type { Command } from "../command.ts";
import { existsSync } from "node:fs";
import { installCommand } from "./install-command.ts";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { uninstallCommand } from "./uninstall-command.ts";
import { writeTestRepo } from "@zambil/core/write-test-repo";

const notes = {
  "welcome.md": "---\ndescription: Welcome.\nhooks: [session-start]\n---\nHello.\n",
};

interface Machine {
  config: CliConfig;
  repo: string;
  opencode: string;
  plugin: string;
  hooks: string;
}

/** A home folder with a `zambil` program on the path, an OpenCode folder and a configuration repo. */
async function testMachine(): Promise<Machine> {
  const home = await mkdtemp(join(tmpdir(), "zambil-opencode-"));
  const bin = join(home, "bin");
  await mkdir(bin);
  await writeFile(join(bin, "zambil"), "#!/bin/sh\n");
  await chmod(join(bin, "zambil"), 0o755);
  const opencode = join(home, "opencode");
  await mkdir(opencode);
  const repo = await writeTestRepo(notes);
  const environment = { home, workingFolder: home, cacheHome: join(home, "cache") };
  const searchPath = [bin];
  const config = { environment, variables: { OPENCODE_CONFIG_DIR: opencode }, searchPath };
  return {
    config,
    repo,
    opencode,
    plugin: join(opencode, "plugins", "zambil.ts"),
    hooks: join(opencode, "zambil.json"),
  };
}

interface RunOptions {
  config: CliConfig;
  args: string[];
}

async function run(command: Command, options: RunOptions) {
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

describe("zambil install --harness opencode", () => {
  test("writes the plugin and zambil.json, and uninstall removes both", async () => {
    const { config, repo, plugin, hooks } = await testMachine();
    const installed = await run(installCommand, {
      config,
      args: ["--repo", repo, "--offline", "--harness", "opencode"],
    });
    const pluginText = await readFile(plugin, "utf8");
    const hookSettings = JSON.parse(await readFile(hooks, "utf8"));
    const removed = await run(uninstallCommand, { config, args: ["--harness", "opencode"] });

    expect({
      pluginLineShown: installed.stdout.includes(`Installed the zambil plugin in ${plugin}.`),
      restartLineShown: installed.stdout.includes(
        "Start a new OpenCode session to load the hooks.",
      ),
      hookNames: Object.keys(hookSettings.hooks).sort(),
      pluginIsZambils: pluginText.startsWith("// zambil:"),
      removedCode: removed.code,
      pluginLeft: existsSync(plugin),
      hooksLeft: existsSync(hooks),
    }).toEqual({
      pluginLineShown: true,
      restartLineShown: true,
      hookNames: ["prompt", "session-start"],
      pluginIsZambils: true,
      removedCode: 0,
      pluginLeft: false,
      hooksLeft: false,
    });
  });

  test("writes no plugin when zambil.json does not parse", async () => {
    const { config, repo, plugin, hooks } = await testMachine();
    await writeFile(hooks, "{ not json");
    const result = await run(installCommand, {
      config,
      args: ["--repo", repo, "--offline", "--harness", "opencode"],
    });
    expect({ code: result.code, pluginWritten: existsSync(plugin) }).toEqual({
      code: 1,
      pluginWritten: false,
    });
  });

  test("says the plugin and the hooks are up to date on a second install, and says that session-start notes wait for the first prompt", async () => {
    const { config, repo, plugin, hooks } = await testMachine();
    const args = ["--repo", repo, "--offline", "--harness", "opencode"];
    const first = await run(installCommand, { config, args });
    const second = await run(installCommand, { config, args });
    expect({
      firstHooks: first.stdout.includes(
        `Installed the zambil hooks (session-start, prompt) in ${hooks}.`,
      ),
      firstSessionLine: first.stdout.includes(
        "OpenCode cannot add notes when a session starts, so zambil adds the session-start notes at the first prompt.",
      ),
      secondPlugin: second.stdout.includes(`In ${plugin}, the zambil plugin is up to date.`),
      secondHooks: second.stdout.includes(
        `In ${hooks}, the zambil hooks (session-start, prompt) are up to date.`,
      ),
      secondSessionLine: second.stdout.includes("OpenCode cannot add notes"),
    }).toEqual({
      firstHooks: true,
      firstSessionLine: true,
      secondPlugin: true,
      secondHooks: true,
      secondSessionLine: true,
    });
  });

  test("stops with exit 1 and names zambil.json when that file does not parse", async () => {
    const { config, repo, hooks } = await testMachine();
    await writeFile(hooks, "{ not json");
    const result = await run(installCommand, {
      config,
      args: ["--repo", repo, "--offline", "--harness", "opencode"],
    });
    expect({
      code: result.code,
      startsWith: result.stderr.startsWith(`zambil changed nothing in ${hooks}: `),
      hooksText: await readFile(hooks, "utf8"),
    }).toEqual({ code: 1, startsWith: true, hooksText: "{ not json" });
  });

  test("says zambil.json changed and the plugin was not written when the plugins folder is read-only", async () => {
    const { config, repo, plugin, hooks, opencode } = await testMachine();
    const plugins = join(opencode, "plugins");
    await mkdir(plugins);
    await chmod(plugins, 0o555);
    const result = await run(installCommand, {
      config,
      args: ["--repo", repo, "--offline", "--harness", "opencode"],
    });
    expect({
      code: result.code,
      hooksWritten: existsSync(hooks),
      startsWithChanged: result.stderr.startsWith(
        `zambil changed ${hooks}, but did not write ${plugin}: `,
      ),
      saysHowToFinish: result.stderr.includes(
        "Fix the folder, then run zambil install --harness opencode again.\n",
      ),
      saidChangedNothing: result.stderr.includes("changed nothing"),
    }).toEqual({
      code: 1,
      hooksWritten: true,
      startsWithChanged: true,
      saysHowToFinish: true,
      saidChangedNothing: false,
    });
    await chmod(plugins, 0o755);
  });

  test("uninstall keeps a plugin whose text is not zambil's and says so", async () => {
    const { config, repo, plugin, opencode } = await testMachine();
    await run(installCommand, {
      config,
      args: ["--repo", repo, "--offline", "--harness", "opencode"],
    });
    await writeFile(plugin, "export default {};\n");
    const removed = await run(uninstallCommand, { config, args: ["--harness", "opencode"] });
    expect({
      code: removed.code,
      kept: removed.stdout.includes(
        `Kept ${plugin}, because it is not the text that zambil wrote.`,
      ),
      pluginText: await readFile(plugin, "utf8"),
      folderLeft: existsSync(opencode),
    }).toEqual({ code: 0, kept: true, pluginText: "export default {};\n", folderLeft: true });
  });

  test("uninstall with no zambil.json reports no hooks removed and creates no file", async () => {
    const { config, hooks } = await testMachine();
    const removed = await run(uninstallCommand, { config, args: ["--harness", "opencode"] });
    expect({
      code: removed.code,
      stdout: removed.stdout,
      hooksWritten: existsSync(hooks),
    }).toEqual({
      code: 0,
      stdout: `${hooks} has no zambil hooks.\nzambil changed no note.\n`,
      hooksWritten: false,
    });
  });

  test("leaves a plugin that zambil did not write, and writes nothing", async () => {
    const { config, repo, plugin, hooks, opencode } = await testMachine();
    await mkdir(join(opencode, "plugins"));
    await writeFile(plugin, "export default {};\n");
    const result = await run(installCommand, {
      config,
      args: ["--repo", repo, "--offline", "--harness", "opencode"],
    });
    expect({
      code: result.code,
      stderr: result.stderr,
      plugin: await readFile(plugin, "utf8"),
      hooksWritten: existsSync(hooks),
    }).toEqual({
      code: 1,
      stderr: `zambil changed nothing: ${plugin} is not a plugin that zambil wrote. Move it, then run zambil install --harness opencode again.\n`,
      plugin: "export default {};\n",
      hooksWritten: false,
    });
  });

  test("an unknown harness is a usage error for install and uninstall", async () => {
    const { config, repo } = await testMachine();
    const installResult = await run(installCommand, {
      config,
      args: ["--repo", repo, "--harness", "foo"],
    });
    const uninstallResult = await run(uninstallCommand, { config, args: ["--harness", "foo"] });
    expect([installResult.code, uninstallResult.code]).toEqual([2, 2]);
    expect(installResult.stderr.split("\n")[0]).toBe(
      '--harness takes claude-code or opencode or pi, not "foo".',
    );
  });
  test.each(['{"theme":"dark"}', '{"theme":"dark","hooks":{"stop":[]}}'])(
    "uninstall leaves a zambil.json with no zambil hooks (%s) byte for byte and says so",
    async (text) => {
      const { config, hooks } = await testMachine();
      await writeFile(hooks, text);
      const removed = await run(uninstallCommand, { config, args: ["--harness", "opencode"] });

      expect({
        code: removed.code,
        unchanged: (await readFile(hooks, "utf8")) === text,
        said: removed.stdout.includes(`${hooks} has no zambil hooks.`),
      }).toEqual({ code: 0, unchanged: true, said: true });
    },
  );
});
