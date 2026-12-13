import { checkNotesFolder } from "./check-notes-folder.ts";
import { describe, expect, test } from "vite-plus/test";
import { mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import type { CliConfig } from "../config.ts";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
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

  test.each([
    ["is a file", fileURLToPath(import.meta.url)],
    ["is missing", join(dirname(fileURLToPath(import.meta.url)), "no-such-notes-folder")],
  ])(
    "the printed init line stops before zambil runs until the new folder is named, when the notes folder %s",
    async (_label, repo) => {
      const config = await configWithRepo(repo);
      const { result } = checkNotesFolder(config, { repoFlag: undefined });
      const [initLine = ""] = result.fixes ?? [];
      const env: NodeJS.ProcessEnv = { ...process.env };
      delete env.NEW_FOLDER;
      const unset = spawnSync("/bin/sh", ["-c", initLine], { encoding: "utf8", env });
      expect({ ran: unset.status === 0, stdout: unset.stdout }).toEqual({ ran: false, stdout: "" });
      const named = {
        ...env,
        NEW_FOLDER: "/notes/new",
      };
      const set = spawnSync("/bin/sh", ["-c", `zambil() { echo "ran zambil $*"; }; ${initLine}`], {
        encoding: "utf8",
        env: named,
      });
      expect(set.stdout).toBe("ran zambil init /notes/new\n");
    },
  );
});
