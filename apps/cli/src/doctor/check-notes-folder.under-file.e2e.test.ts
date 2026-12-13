import { checkNotesFolder } from "./check-notes-folder.ts";
import { describe, expect, test } from "vite-plus/test";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import type { CliConfig } from "../config.ts";
import { join } from "node:path";
import { quoteArgument } from "@zambil/core/quote-argument";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

/** A home folder whose config file names `repo` as the notes folder, and the config that runs against it. */
async function configWithRepo(repo: string): Promise<CliConfig> {
  const home = await mkdtemp(join(tmpdir(), "zambil-notes-under-file-"));
  const configFolder = join(home, ".config", "zambil");
  await mkdir(configFolder, { recursive: true });
  await writeFile(join(configFolder, "config.json"), JSON.stringify({ repo }));
  const environment = { home, workingFolder: home };
  return { environment, variables: { CLAUDE_CONFIG_DIR: join(home, ".claude") }, searchPath: [] };
}

describe("checkNotesFolder when the configured folder sits under a file", () => {
  test("prints a mv that moves the blocking file, and the printed command works", async () => {
    const dir = await mkdtemp(join(tmpdir(), "zambil-notes-under-file-dir-"));
    const blocker = join(dir, "notes.md");
    const repo = join(blocker, "sub");
    await writeFile(blocker, "blocking file\n");
    const config = await configWithRepo(repo);
    const { result } = checkNotesFolder(config, { repoFlag: undefined });
    const move = (result.fixes ?? []).find((fix) => fix.startsWith("mv "));
    expect(move).toBeDefined();
    expect(move).toBe(
      `mv ${quoteArgument(blocker)} ${quoteArgument(`${blocker}.mine`)}   # move the file out of the way, then run zambil init to start over`,
    );
    const moved = spawnSync("/bin/sh", ["-c", move ?? ""], { encoding: "utf8" });
    expect(moved.status).toBe(0);
    expect(await readFile(`${blocker}.mine`, "utf8")).toBe("blocking file\n");
  });
});
