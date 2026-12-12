import { checkNotesFolder } from "./check-notes-folder.ts";
import { describe, expect, test } from "vite-plus/test";
import { mkdir, mkdtemp, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { quoteArgument } from "@zambil/core/quote-argument";
import { readFileSync, readlinkSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

describe("checkNotesFolder when a backup name is a dangling symlink", () => {
  test("does not print a mv that replaces the dangling symlink", async () => {
    const dir = await mkdtemp(join(tmpdir(), "zambil-notes-dangling-"));
    const home = join(dir, "home");
    await mkdir(join(home, ".config", "zambil"), { recursive: true });
    const notes = join(dir, "notes");
    const link = `${notes}.mine`;
    const target = join(dir, "missing-target");
    await writeFile(notes, "blocking file\n");
    await symlink(target, link);
    const repo = join(notes, "sub");
    const config = {
      environment: { home, workingFolder: home },
      variables: { CLAUDE_CONFIG_DIR: join(home, ".claude") },
      searchPath: [],
    };
    const { result } = checkNotesFolder(config, { repoFlag: repo });
    const move = result.fixes?.[0] ?? "";
    const moved = spawnSync("/bin/sh", ["-c", move], { encoding: "utf8" });
    expect({
      fixes: result.fixes,
      moveStatus: moved.status,
      linkTarget: readlinkSync(link),
      backup: readFileSync(`${link}.1`, "utf8"),
    }).toEqual({
      fixes: [
        `mv ${quoteArgument(notes)} ${quoteArgument(`${link}.1`)}   # move the file out of the way, then create the folder`,
        `mkdir -p ${quoteArgument(repo)}   # or run zambil doctor --repo <the right folder>`,
      ],
      moveStatus: 0,
      linkTarget: target,
      backup: "blocking file\n",
    });
  });
});
