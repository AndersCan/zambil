import { afterEach, describe, expect, test } from "vite-plus/test";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { checkHooks } from "./check-hooks.ts";
import { checkNotesFolder } from "./check-notes-folder.ts";
import type { CliConfig } from "../config.ts";
import { installCommand } from "../install/install-command.ts";
import { mainPath } from "../install/link-hint.ts";
import { opencodeHarness } from "@zambil/opencode/harness";
import { writeTestRepo } from "@zambil/core/write-test-repo";

const silent = { write: () => {}, error: () => {} };
const input = { readAll: () => Promise.resolve("") };
const now = new Date(2026, 10, 27);

const folders: string[] = [];

afterEach(async () => {
  await Promise.all(folders.splice(0).map((folder) => rm(folder, { recursive: true })));
});

describe("checkHooks with an OpenCode plugin", () => {
  test("says the plugin cannot run the hooks when its file is missing, and that the files differ when it is edited", async () => {
    const home = await mkdtemp(join(tmpdir(), "zambil-check-hooks-"));
    folders.push(home);
    const bin = join(home, ".local", "bin");
    await mkdir(bin, { recursive: true });
    const zambilPath = join(bin, "zambil");
    await symlink(mainPath(), zambilPath);
    const repo = await writeTestRepo({ "welcome.md": "---\nhooks: session-start\n---\nHello.\n" });
    const environment = { home, workingFolder: home, cacheHome: join(home, ".cache") };
    const opencode = join(home, "opencode");
    const config: CliConfig = {
      environment,
      variables: { OPENCODE_CONFIG_DIR: opencode },
      searchPath: [bin],
    };
    const args = ["--repo", repo, "--offline", "--harness", "opencode"];
    const code = await installCommand.run({ args, config, input, output: silent, now });
    expect(code).toBe(0);

    const notes = checkNotesFolder(config, { repoFlag: repo }).repo;
    const options = {
      config,
      repo: notes,
      zambilPath,
      repoFlag: repo,
      harness: opencodeHarness,
    };
    const plugin = join(opencode, "plugins", "zambil.ts");
    const text = await readFile(plugin, "utf8");
    const settings = join(opencode, "zambil.json");

    await rm(plugin);
    const missing = await checkHooks(options);
    await writeFile(plugin, `${text}\n// edited by hand\n`);
    const edited = await checkHooks(options);

    expect({ missing: missing.text, edited: edited.text }).toEqual({
      missing: `The zambil hooks for OpenCode in ${settings} are the ones zambil install writes, but the plugin cannot run them.`,
      edited: `The zambil hooks for OpenCode in ${settings} are the ones zambil install writes, but the files that run them are not.`,
    });
  });
});
