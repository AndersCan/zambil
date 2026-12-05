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
  const config = { environment, opencodeConfigFolder: opencode, searchPath };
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
      hookNames: Object.keys(hookSettings.hooks).sort(),
      pluginIsZambils: pluginText.startsWith("// zambil:"),
      removedCode: removed.code,
      pluginLeft: existsSync(plugin),
      hooksLeft: existsSync(hooks),
    }).toEqual({
      pluginLineShown: true,
      hookNames: ["prompt", "session-start"],
      pluginIsZambils: true,
      removedCode: 0,
      pluginLeft: false,
      hooksLeft: false,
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
      '--harness takes claude-code or opencode, not "foo".',
    );
  });
});
