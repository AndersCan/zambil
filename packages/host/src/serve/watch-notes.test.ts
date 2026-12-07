import { chmodSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { expect, test } from "vite-plus/test";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { watchNotes } from "./watch-notes.ts";

const delayMs = 150;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitUntil(isDone: () => boolean): Promise<void> {
  const deadline = Date.now() + 2000;
  while (!isDone() && Date.now() < deadline) {
    await sleep(10);
  }
}

function startWatching(root: string): { stop: () => void; callCount: () => number } {
  let calls = 0;
  const stop = watchNotes(root, {
    onChange: () => {
      calls += 1;
    },
    delayMs,
    warn: () => {},
  });
  return { stop, callCount: () => calls };
}

test("does not call onChange for a .md file whose name only contains .md in the middle", async () => {
  const root = mkdtempSync(join(tmpdir(), "watch-notes-"));
  const watched = startWatching(root);
  try {
    await sleep(100);
    writeFileSync(join(root, "notes.md.bak"), "backup");
    await sleep(delayMs * 3);
    expect(watched.callCount()).toStrictEqual(0);
  } finally {
    watched.stop();
    rmSync(root, { recursive: true, force: true });
  }
});

test("does not call onChange for a .md file in a .git folder below the root", async () => {
  const root = mkdtempSync(join(tmpdir(), "watch-notes-"));
  mkdirSync(join(root, "projects", ".git"), { recursive: true });
  const watched = startWatching(root);
  try {
    await sleep(100);
    writeFileSync(join(root, "projects", ".git", "note.md"), "# git");
    await sleep(delayMs * 3);
    expect(watched.callCount()).toStrictEqual(0);
  } finally {
    watched.stop();
    rmSync(root, { recursive: true, force: true });
  }
});

test("does not call onChange for a .md file in an .obsidian folder", async () => {
  const root = mkdtempSync(join(tmpdir(), "watch-notes-"));
  mkdirSync(join(root, ".obsidian"));
  const watched = startWatching(root);
  try {
    await sleep(100);
    writeFileSync(join(root, ".obsidian", "note.md"), "# obsidian");
    await sleep(delayMs * 3);
    expect(watched.callCount()).toStrictEqual(0);
  } finally {
    watched.stop();
    rmSync(root, { recursive: true, force: true });
  }
});

test("calls onChange for a .md file in a folder whose name only contains .git", async () => {
  const root = mkdtempSync(join(tmpdir(), "watch-notes-"));
  mkdirSync(join(root, "my.git-notes"));
  const watched = startWatching(root);
  try {
    await sleep(100);
    writeFileSync(join(root, "my.git-notes", "a.md"), "# a");
    await sleep(delayMs * 3);
    expect(watched.callCount()).toStrictEqual(1);
  } finally {
    watched.stop();
    rmSync(root, { recursive: true, force: true });
  }
});

test("restarts the delay on each change, so a steady stream of writes waits for quiet", async () => {
  const root = mkdtempSync(join(tmpdir(), "watch-notes-"));
  const watched = startWatching(root);
  try {
    await sleep(100);
    writeFileSync(join(root, "a.md"), "a");
    await sleep(delayMs / 2);
    writeFileSync(join(root, "b.md"), "b");
    await sleep(delayMs / 2);
    writeFileSync(join(root, "c.md"), "c");
    await sleep(delayMs / 2);
    expect(watched.callCount()).toStrictEqual(0);
    await sleep(delayMs * 3);
    expect(watched.callCount()).toStrictEqual(1);
  } finally {
    watched.stop();
    rmSync(root, { recursive: true, force: true });
  }
});

test("watchNotes does not throw on a folder it cannot read, and warns once", () => {
  const root = mkdtempSync(join(tmpdir(), "watch-notes-"));
  writeFileSync(join(root, "a.md"), "A.\n");
  mkdirSync(join(root, "locked"));
  chmodSync(join(root, "locked"), 0o000);
  const warnings: string[] = [];
  try {
    let stop: (() => void) | undefined;
    expect(() => {
      stop = watchNotes(root, {
        delayMs,
        onChange: () => {},
        warn: (message) => warnings.push(message),
      });
    }).not.toThrow();
    expect(warnings).toStrictEqual([expect.stringContaining("EACCES")]);
    stop?.();
  } finally {
    chmodSync(join(root, "locked"), 0o755);
    rmSync(root, { recursive: true, force: true });
  }
});

test("a folder made unreadable after start warns and does not crash the process", async () => {
  const root = mkdtempSync(join(tmpdir(), "watch-notes-"));
  const warnings: string[] = [];
  const stop = watchNotes(root, {
    delayMs,
    onChange: () => {},
    warn: (message) => warnings.push(message),
  });
  try {
    await sleep(100);
    mkdirSync(join(root, "locked"));
    await sleep(100);
    chmodSync(join(root, "locked"), 0o000);
    await waitUntil(() => warnings.length > 0);
    expect(warnings).toStrictEqual([expect.stringContaining("EACCES")]);
  } finally {
    chmodSync(join(root, "locked"), 0o755);
    stop();
    rmSync(root, { recursive: true, force: true });
  }
});

test("calls onChange for a .md written in a folder made after start", async () => {
  const root = mkdtempSync(join(tmpdir(), "watch-notes-"));
  let callCount = 0;
  const stop = watchNotes(root, {
    delayMs,
    onChange: () => {
      callCount += 1;
    },
    warn: () => {},
  });
  try {
    await sleep(100);
    mkdirSync(join(root, "later"));
    await sleep(100);
    writeFileSync(join(root, "later", "note.md"), "# later");
    await sleep(delayMs * 3);
    expect(callCount).toStrictEqual(1);
  } finally {
    stop();
    rmSync(root, { recursive: true, force: true });
  }
});

test("calls onChange for a .md written in a deeply nested folder made after start", async () => {
  const root = mkdtempSync(join(tmpdir(), "watch-notes-"));
  let callCount = 0;
  const stop = watchNotes(root, {
    delayMs,
    onChange: () => {
      callCount += 1;
    },
    warn: () => {},
  });
  try {
    await sleep(100);
    mkdirSync(join(root, "a", "b", "c"), { recursive: true });
    await sleep(100);
    writeFileSync(join(root, "a", "b", "c", "deep.md"), "# deep");
    await sleep(delayMs * 3);
    expect(callCount).toStrictEqual(1);
  } finally {
    stop();
    rmSync(root, { recursive: true, force: true });
  }
});

test("a folder deleted and made again is still watched", async () => {
  const root = mkdtempSync(join(tmpdir(), "watch-notes-"));
  mkdirSync(join(root, "a"));
  const watched = startWatching(root);
  try {
    await sleep(100);
    rmSync(join(root, "a"), { recursive: true });
    await sleep(100);
    mkdirSync(join(root, "a"));
    await sleep(delayMs * 3);
    const callsBefore = watched.callCount();
    writeFileSync(join(root, "a", "note.md"), "# n");
    await waitUntil(() => watched.callCount() > callsBefore);
    expect(watched.callCount()).toStrictEqual(callsBefore + 1);
  } finally {
    watched.stop();
    rmSync(root, { recursive: true, force: true });
  }
});

test("a folder of notes moved into the root calls onChange", async () => {
  const root = mkdtempSync(join(tmpdir(), "watch-notes-"));
  const outside = mkdtempSync(join(tmpdir(), "watch-outside-"));
  writeFileSync(join(outside, "note.md"), "# n");
  const watched = startWatching(root);
  try {
    await sleep(100);
    renameSync(outside, join(root, "moved"));
    await waitUntil(() => watched.callCount() > 0);
    expect(watched.callCount()).toStrictEqual(1);
  } finally {
    watched.stop();
    rmSync(root, { recursive: true, force: true });
  }
});

test("a folder of notes deleted from the root calls onChange", async () => {
  const root = mkdtempSync(join(tmpdir(), "watch-notes-"));
  mkdirSync(join(root, "gone"));
  writeFileSync(join(root, "gone", "note.md"), "# n");
  const watched = startWatching(root);
  try {
    await sleep(100);
    rmSync(join(root, "gone"), { recursive: true });
    await waitUntil(() => watched.callCount() > 0);
    expect(watched.callCount()).toStrictEqual(1);
  } finally {
    watched.stop();
    rmSync(root, { recursive: true, force: true });
  }
});

interface MovedFolderOptions {
  files: Record<string, string>;
}

async function callsAfterMovingIn(options: MovedFolderOptions): Promise<number> {
  const root = mkdtempSync(join(tmpdir(), "watch-notes-"));
  const outside = mkdtempSync(join(tmpdir(), "watch-outside-"));
  for (const [path, text] of Object.entries(options.files)) {
    mkdirSync(join(outside, path, ".."), { recursive: true });
    writeFileSync(join(outside, path), text);
  }
  const watched = startWatching(root);
  try {
    await sleep(100);
    renameSync(outside, join(root, "moved"));
    await sleep(delayMs * 3);
    return watched.callCount();
  } finally {
    watched.stop();
    rmSync(root, { recursive: true, force: true });
  }
}

test("a folder moved in with a note only in a folder below it calls onChange", async () => {
  expect(
    await callsAfterMovingIn({ files: { "sub/note.md": "# n", "other.txt": "x" } }),
  ).toStrictEqual(1);
});

test("a folder moved in with no .md file does not call onChange", async () => {
  expect(
    await callsAfterMovingIn({ files: { "readme.txt": "x", "sub/data.json": "{}" } }),
  ).toStrictEqual(0);
});

test("a folder moved in that holds only an unreadable folder warns and does not call onChange", async () => {
  const root = mkdtempSync(join(tmpdir(), "watch-notes-"));
  const outside = mkdtempSync(join(tmpdir(), "watch-outside-"));
  mkdirSync(join(outside, "locked"));
  chmodSync(join(outside, "locked"), 0o000);
  let calls = 0;
  const warnings: string[] = [];
  const stop = watchNotes(root, {
    onChange: () => {
      calls += 1;
    },
    delayMs,
    warn: (message) => warnings.push(message),
  });
  try {
    await sleep(100);
    renameSync(outside, join(root, "moved"));
    await waitUntil(() => warnings.length > 0);
    await sleep(delayMs * 3);
    expect({ calls, warnings }).toStrictEqual({
      calls: 0,
      warnings: [expect.stringMatching(/EACCES/)],
    });
  } finally {
    stop();
    chmodSync(join(root, "moved", "locked"), 0o755);
    rmSync(root, { recursive: true, force: true });
  }
});

test("a folder of notes moved out of the root calls onChange", async () => {
  const root = mkdtempSync(join(tmpdir(), "watch-notes-"));
  const away = mkdtempSync(join(tmpdir(), "watch-away-"));
  mkdirSync(join(root, "a"));
  writeFileSync(join(root, "a", "note.md"), "# n");
  const watched = startWatching(root);
  try {
    await sleep(100);
    renameSync(join(root, "a"), join(away, "a"));
    await sleep(delayMs * 3);
    expect(watched.callCount()).toStrictEqual(1);
  } finally {
    watched.stop();
    rmSync(root, { recursive: true, force: true });
    rmSync(away, { recursive: true, force: true });
  }
});

test("a nested folder moved out and made again is watched, and the moved copy is not", async () => {
  const root = mkdtempSync(join(tmpdir(), "watch-notes-"));
  const away = mkdtempSync(join(tmpdir(), "watch-away-"));
  mkdirSync(join(root, "a", "b"), { recursive: true });
  const watched = startWatching(root);
  try {
    await sleep(100);
    renameSync(join(root, "a"), join(away, "a"));
    await sleep(100);
    mkdirSync(join(root, "a", "b"), { recursive: true });
    await sleep(delayMs * 3);
    const callsBefore = watched.callCount();
    writeFileSync(join(away, "a", "b", "outside.md"), "# o");
    await sleep(delayMs * 3);
    const callsAfterOutside = watched.callCount();
    writeFileSync(join(root, "a", "b", "note.md"), "# n");
    await sleep(delayMs * 3);
    expect([callsAfterOutside, watched.callCount()]).toStrictEqual([callsBefore, callsBefore + 1]);
  } finally {
    watched.stop();
    rmSync(root, { recursive: true, force: true });
    rmSync(away, { recursive: true, force: true });
  }
});

test("a folder moved in over an empty folder of the same name is watched", async () => {
  const root = mkdtempSync(join(tmpdir(), "watch-notes-"));
  const away = mkdtempSync(join(tmpdir(), "watch-away-"));
  mkdirSync(join(root, "a"));
  mkdirSync(join(away, "a"));
  const watched = startWatching(root);
  try {
    await sleep(100);
    renameSync(join(away, "a"), join(root, "a"));
    await sleep(delayMs * 3);
    const callsBefore = watched.callCount();
    writeFileSync(join(root, "a", "note.md"), "# n");
    await sleep(delayMs * 3);
    expect(watched.callCount()).toStrictEqual(callsBefore + 1);
  } finally {
    watched.stop();
    rmSync(root, { recursive: true, force: true });
    rmSync(away, { recursive: true, force: true });
  }
});
