import { blockingEntry, checkNotesFolder } from "./check-notes-folder.ts";
import { describe, expect, test } from "vite-plus/test";
import { mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import type { CliConfig } from "../config.ts";
import { join } from "node:path";
import { quoteArgument } from "@zambil/core/quote-argument";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

/** Runs one printed fix line with the shell, as a user would paste it. */
function runShell(command: string | undefined) {
  return spawnSync("/bin/sh", ["-c", command ?? ""], { encoding: "utf8" });
}

/** A home folder whose config file names `repo` as the notes folder, and the config that runs against it. */
async function configWithRepo(repo: string): Promise<CliConfig> {
  const home = await mkdtemp(join(tmpdir(), "zambil-notes-folder-"));
  const configFolder = join(home, ".config", "zambil");
  await mkdir(configFolder, { recursive: true });
  await writeFile(join(configFolder, "config.json"), JSON.stringify({ repo }));
  const environment = { home, workingFolder: home };
  return { environment, variables: { CLAUDE_CONFIG_DIR: join(home, ".claude") }, searchPath: [] };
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
      "zambil init '<new folder>'   # if you moved the folder",
      `mv ${quoteArgument(repo)} ${quoteArgument(`${repo}.mine.1`)}   # move the file out of the way, then run zambil init to start over`,
    ]);
    expect(await readFile(`${repo}.mine`, "utf8")).toBe("older backup\n");
  });

  test("prints a fix for a notes path given by --repo that is a file, and the printed commands work", async () => {
    const dir = await mkdtemp(join(tmpdir(), "zambil-notes-flag-"));
    const repo = join(dir, "notes.md");
    await writeFile(repo, "hi\n");
    const config = await configWithRepo(join(dir, "elsewhere"));
    const { result } = checkNotesFolder(config, { repoFlag: repo });
    const [move = "", makeFolder = ""] = result.fixes ?? [];
    expect({ level: result.level, fixes: result.fixes }).toEqual({
      level: "fail",
      fixes: [
        `mv ${quoteArgument(repo)} ${quoteArgument(`${repo}.mine`)}   # move the file out of the way, then create the folder`,
        `mkdir -p ${quoteArgument(repo)}   # or run zambil doctor --repo <the right folder>`,
      ],
    });
    const moved = runShell(move);
    const madeFolder = runShell(makeFolder);
    expect({ moveStatus: moved.status, mkdirStatus: madeFolder.status }).toEqual({
      moveStatus: 0,
      mkdirStatus: 0,
    });
    expect(await readFile(`${repo}.mine`, "utf8")).toBe("hi\n");
    expect((await stat(repo)).isDirectory()).toBe(true);
  });

  test("moves the file that blocks an ancestor of a notes path given by --repo, and the printed commands work", async () => {
    const dir = await mkdtemp(join(tmpdir(), "zambil-notes-ancestor-"));
    const blocker = join(dir, "notes.md");
    const repo = join(blocker, "sub");
    await writeFile(blocker, "hi\n");
    const config = await configWithRepo(join(dir, "elsewhere"));
    const { result } = checkNotesFolder(config, { repoFlag: repo });
    const [move = "", makeFolder = ""] = result.fixes ?? [];
    expect({ level: result.level, fixes: result.fixes }).toEqual({
      level: "fail",
      fixes: [
        `mv ${quoteArgument(blocker)} ${quoteArgument(`${blocker}.mine`)}   # move the file out of the way, then create the folder`,
        `mkdir -p ${quoteArgument(repo)}   # or run zambil doctor --repo <the right folder>`,
      ],
    });
    const moved = runShell(move);
    const madeFolder = runShell(makeFolder);
    expect({ moveStatus: moved.status, mkdirStatus: madeFolder.status }).toEqual({
      moveStatus: 0,
      mkdirStatus: 0,
    });
    expect(await readFile(`${blocker}.mine`, "utf8")).toBe("hi\n");
    expect((await stat(repo)).isDirectory()).toBe(true);
  });
});

describe("blockingEntry", () => {
  test("walks up to the root and returns it when nothing on the path exists", () => {
    expect(blockingEntry("/a/b/c", { exists: () => false })).toBe("/");
  });

  test("returns the path itself when it exists", () => {
    expect(blockingEntry("/a/b/c", { exists: (candidate) => candidate === "/a/b/c" })).toBe(
      "/a/b/c",
    );
  });
});
