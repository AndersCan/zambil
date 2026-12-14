import { blockingEntry, checkNotesFolder } from "./check-notes-folder.ts";
import { describe, expect, test } from "vite-plus/test";
import type { CliConfig } from "../config.ts";
import { quoteArgument } from "@zambil/core/quote-argument";
import { right } from "@zambil/core/either";

/** A config whose notes folder is `repo`, and a fake disk that holds the entries in `entries`. */
function fakeSetup(repo: string, entries: Set<string>) {
  const config: CliConfig = {
    environment: { home: "/fake/home", workingFolder: "/fake/home" },
    variables: { CLAUDE_CONFIG_DIR: "/fake/home/.claude" },
    searchPath: [],
  };
  const files = {
    exists: (candidate: string) => entries.has(candidate),
    entryExists: (candidate: string) => entries.has(candidate),
  };
  function locate() {
    return right({ root: repo, source: "user-config" as const, written: repo });
  }
  function open() {
    return { ok: false as const, error: `The configuration repo ${repo} is not a folder.` };
  }
  return { config, files, locate, open };
}

describe("checkNotesFolder", () => {
  test("moves a file in the notes folder's place to a free name, quoting the whole path", () => {
    const repo = "/fake/notes/my notes";
    const entries = new Set([repo, `${repo}.mine`]);
    const { config, files, locate, open } = fakeSetup(repo, entries);
    const { result } = checkNotesFolder(config, { repoFlag: undefined, files, locate, open });
    expect(result.fixes).toEqual([
      'zambil init "${NEW_FOLDER:?set NEW_FOLDER to the new folder first}"   # if you moved the folder',
      `mv ${quoteArgument(repo)} ${quoteArgument(`${repo}.mine.1`)}   # move the file out of the way, then run zambil init to start over`,
    ]);
    expect(entries.has(`${repo}.mine`)).toBe(true);
  });

  test("skips a dangling symlink in the backup name, since it still takes the name", () => {
    const repo = "/fake/notes/my notes";
    const entries = new Set([repo, `${repo}.mine`]);
    const { config, locate, open } = fakeSetup(repo, entries);
    const files = {
      exists: (candidate: string) => candidate === repo,
      entryExists: (candidate: string) => entries.has(candidate),
    };
    const { result } = checkNotesFolder(config, { repoFlag: undefined, files, locate, open });
    expect(result.fixes?.[1]).toBe(
      `mv ${quoteArgument(repo)} ${quoteArgument(`${repo}.mine.1`)}   # move the file out of the way, then run zambil init to start over`,
    );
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
