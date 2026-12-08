import { describe, expect, test } from "vite-plus/test";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { checkNotesFolder } from "./check-notes-folder.ts";
import type { CliConfig } from "../config.ts";
import { join } from "node:path";
import { quoteArgument } from "@zambil/core/quote-argument";
import { tmpdir } from "node:os";

/** A home folder whose config file names `repo` as the notes folder, and the config that runs against it. */
async function configWithRepo(repo: string): Promise<CliConfig> {
  const home = await mkdtemp(join(tmpdir(), "zambil-notes-folder-"));
  const configFolder = join(home, ".config", "zambil");
  await mkdir(configFolder, { recursive: true });
  await writeFile(join(configFolder, "config.json"), JSON.stringify({ repo }));
  const environment = { home, workingFolder: home };
  return { environment, claudeConfigFolder: join(home, ".claude"), searchPath: [] };
}

describe("checkNotesFolder", () => {
  test("moves a file in the notes folder's place to a free name, quoting the whole path", async () => {
    const dir = await mkdtemp(join(tmpdir(), "zambil-notes-"));
    const repo = join(dir, "my notes");
    await writeFile(repo, "not a folder\n");
    await writeFile(`${repo}.mine`, "older backup\n");
    const config = await configWithRepo(repo);
    const { result } = checkNotesFolder(config, { repoFlag: undefined });
    expect(result.fixes).toEqual([
      "zambil init <new folder>   # if you moved the folder",
      `mv ${quoteArgument(repo)} ${quoteArgument(`${repo}.mine.1`)}   # move the file out of the way, then run zambil init to start over`,
    ]);
    expect(await readFile(`${repo}.mine`, "utf8")).toBe("older backup\n");
  });
});
