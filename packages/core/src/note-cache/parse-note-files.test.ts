import { afterAll, describe, expect, test } from "vite-plus/test";
import { existsSync, mkdtempSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadRepo } from "../repo/load-repo.ts";
import { noteCachePath } from "./note-cache-file.ts";
import type { NoteFile } from "../note/note-file.ts";
import { parseNoteFiles } from "./parse-note-files.ts";
import { readTextFile } from "../repo/read-text-file.ts";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { writeTestRepo } from "../repo/write-test-repo.ts";

const minuteAgo = new Date(Date.now() - 60_000);

/** The folders that a test makes in the temporary folder. Each test must remove its own. */
const scratchFolders: string[] = [];

function makeScratchFolder(prefix: string): string {
  const folder = mkdtempSync(join(tmpdir(), prefix));
  scratchFolders.push(folder);
  return folder;
}

afterAll(() => {
  const leftover = scratchFolders.filter((folder) => existsSync(folder));
  for (const folder of scratchFolders) rmSync(folder, { recursive: true, force: true });
  const names = leftover.join(", ");
  if (leftover.length > 0) throw new Error(`Test left folders behind: ${names}`);
});

interface LoadOptions {
  cacheFolder?: string;
}

function descriptions(root: string, options: LoadOptions) {
  const repo = loadRepo(root, options);
  return repo.ok ? repo.value.notes.map((note) => note.description) : repo.error;
}

const loadRepoUrl = new URL("../repo/load-repo.ts", import.meta.url).href;

/** The repo to load, and the cache folder that both processes share. */
interface ExpiryInOptions {
  root: string;
  cacheFolder: string;
}

/** The expiry time of the one note of the repo, as a new Node process in the time zone reads it. */
function expiryIn(timeZone: string, options: ExpiryInOptions): string {
  const script = [
    `const { loadRepo } = await import(${JSON.stringify(loadRepoUrl)});`,
    `const repo = loadRepo(${JSON.stringify(options.root)}, { cacheFolder: ${JSON.stringify(options.cacheFolder)} });`,
    "console.log(repo.value.notes[0].expiry.time.toISOString());",
  ].join("\n");
  const run = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
    encoding: "utf8",
    env: { TZ: timeZone },
  });
  return run.stdout.trim();
}

describe("parseNoteFiles", () => {
  test("reuses a parsed note while its file is unchanged, and parses it again after any write", async () => {
    const root = await writeTestRepo({
      "deploy.md": "---\ndescription: Deploy A.\nexpires: 2030-01-01\n---\nText.\n",
    });
    const path = join(root, "deploy.md");
    const cacheFolder = mkdtempSync(join(tmpdir(), "zambil-cache-"));
    const cachePath = noteCachePath(root, { cacheFolder });
    utimesSync(path, minuteAgo, minuteAgo);
    const fresh = loadRepo(root);
    loadRepo(root, { cacheFolder });
    const written = statSync(cachePath).mtimeMs;
    const cached = loadRepo(root, { cacheFolder });
    const isRewritten = statSync(cachePath).mtimeMs !== written;
    writeFileSync(path, "---\ndescription: Deploy B.\nexpires: 2030-01-01\n---\nText.\n");
    utimesSync(path, minuteAgo, minuteAgo);
    const sameSizeAndTime = descriptions(root, { cacheFolder });
    writeFileSync(cachePath, "{");
    const brokenCache = descriptions(root, { cacheFolder });
    expect({
      cached: cached.ok ? cached.value.notes : [],
      isRewritten,
      sameSizeAndTime,
      brokenCache,
      withoutCache: descriptions(root, {}),
    }).toEqual({
      cached: fresh.ok ? fresh.value.notes : [],
      isRewritten: false,
      sameSizeAndTime: ["Deploy B."],
      brokenCache: ["Deploy B."],
      withoutCache: ["Deploy B."],
    });
  });

  test("parses a file again on the next load when it changed in the last two seconds", async () => {
    const root = await writeTestRepo({ "deploy.md": "---\ndescription: Deploy A.\n---\n" });
    const path = join(root, "deploy.md");
    const cacheFolder = mkdtempSync(join(tmpdir(), "zambil-cache-"));
    const first = descriptions(root, { cacheFolder });
    const isCached = existsSync(noteCachePath(root, { cacheFolder }));
    const { mtime } = statSync(path);
    writeFileSync(path, "---\ndescription: Deploy B.\n---\n");
    utimesSync(path, mtime, mtime);
    expect({ first, isCached, second: descriptions(root, { cacheFolder }) }).toEqual({
      first: ["Deploy A."],
      isCached: false,
      second: ["Deploy B."],
    });
  });

  test("reads an expiry date again in another time zone", async () => {
    const root = await writeTestRepo({
      "deploy.md": "---\ndescription: Deploy.\nexpires: 2030-01-01\n---\n",
    });
    utimesSync(join(root, "deploy.md"), minuteAgo, minuteAgo);
    const cacheFolder = mkdtempSync(join(tmpdir(), "zambil-cache-"));
    const utc = expiryIn("UTC", { root, cacheFolder });
    const tokyo = expiryIn("Asia/Tokyo", { root, cacheFolder });
    expect({ utc, tokyo }).toEqual({
      utc: "2030-01-01T00:00:00.000Z",
      tokyo: "2029-12-31T15:00:00.000Z",
    });
  });

  test("reads no unchanged note file again when the cache holds its note", () => {
    try {
      const root = makeScratchFolder("zambil-repo-");
      const names = ["a.md", "b.md"];
      const files: NoteFile[] = names.map((name) => ({
        path: name,
        name: name.slice(0, -3),
        kind: "note",
      }));
      for (const [position, name] of names.entries()) {
        const path = join(root, name);
        writeFileSync(path, `---\ndescription: Note ${position}.\n---\n`);
        utimesSync(path, minuteAgo, minuteAgo);
      }
      const cacheFolder = makeScratchFolder("zambil-cache-");
      const reads: string[] = [];
      function readText(path: string) {
        reads.push(path);
        return readTextFile(path);
      }
      const options = { root, cacheFolder, readText };
      const first = parseNoteFiles(files, options);
      const firstReads = reads.splice(0);
      const second = parseNoteFiles(files, options);
      expect({
        firstReads: firstReads.map((path) => path.slice(root.length + 1)),
        secondReads: reads.map((path) => path.slice(root.length + 1)),
        second: second.notes.map((note) => note.description),
      }).toEqual({
        firstReads: names,
        secondReads: [],
        second: first.notes.map((note) => note.description),
      });
    } finally {
      for (const folder of scratchFolders.splice(0)) {
        rmSync(folder, { recursive: true, force: true });
      }
    }
  });
});
