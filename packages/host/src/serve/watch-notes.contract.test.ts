import { expect, test } from "vite-plus/test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { watchNotes } from "./watch-notes.ts";

const burstDelayMs = 50;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitUntil(isDone: () => boolean): Promise<void> {
  const deadline = Date.now() + 2000;
  while (!isDone() && Date.now() < deadline) {
    await sleep(10);
  }
}

function makeWatchedFolder(): string {
  return mkdtempSync(join(tmpdir(), "watch-"));
}

test("calls onChange once, delayMs after the last .md write of a burst of three", async () => {
  const root = makeWatchedFolder();
  let callCount = 0;
  const stopWatching = watchNotes(root, {
    onChange: () => {
      callCount += 1;
    },
    delayMs: burstDelayMs,
    warn: () => {},
  });
  try {
    await sleep(100);
    writeFileSync(join(root, "first.md"), "# first");
    writeFileSync(join(root, "second.md"), "# second");
    writeFileSync(join(root, "third.md"), "# third");
    await waitUntil(() => callCount > 0);
    await sleep(200);
    expect(callCount).toBe(1);
  } finally {
    stopWatching();
    rmSync(root, { recursive: true, force: true });
  }
});

test("does not call onChange for a change to a .txt file", async () => {
  const root = makeWatchedFolder();
  let callCount = 0;
  const stopWatching = watchNotes(root, {
    onChange: () => {
      callCount += 1;
    },
    delayMs: burstDelayMs,
    warn: () => {},
  });
  try {
    await sleep(100);
    writeFileSync(join(root, "plain.txt"), "plain text");
    await sleep(300);
    expect(callCount).toBe(0);
  } finally {
    stopWatching();
    rmSync(root, { recursive: true, force: true });
  }
});

test("does not call onChange for a .md change under .git or .obsidian", async () => {
  const root = makeWatchedFolder();
  mkdirSync(join(root, ".git"));
  mkdirSync(join(root, ".obsidian"));
  let callCount = 0;
  const stopWatching = watchNotes(root, {
    onChange: () => {
      callCount += 1;
    },
    delayMs: burstDelayMs,
    warn: () => {},
  });
  try {
    await sleep(100);
    writeFileSync(join(root, ".git", "x.md"), "# git");
    writeFileSync(join(root, ".obsidian", "workspace.json"), "{}");
    await sleep(300);
    expect(callCount).toBe(0);
  } finally {
    stopWatching();
    rmSync(root, { recursive: true, force: true });
  }
});

test("calls onChange for a .md written in a folder made after watching started", async () => {
  const root = makeWatchedFolder();
  let callCount = 0;
  const stopWatching = watchNotes(root, {
    onChange: () => {
      callCount += 1;
    },
    delayMs: burstDelayMs,
    warn: () => {},
  });
  try {
    await sleep(100);
    mkdirSync(join(root, "later"));
    await sleep(100);
    writeFileSync(join(root, "later", "note.md"), "# later");
    await waitUntil(() => callCount > 0);
    await sleep(200);
    expect(callCount).toBe(1);
  } finally {
    stopWatching();
    rmSync(root, { recursive: true, force: true });
  }
});

test("returned stop function drops a pending onChange call", async () => {
  const root = makeWatchedFolder();
  let callCount = 0;
  let stopped = false;
  const stopWatching = watchNotes(root, {
    onChange: () => {
      callCount += 1;
    },
    delayMs: burstDelayMs,
    warn: () => {},
  });
  try {
    await sleep(100);
    writeFileSync(join(root, "pending.md"), "# pending");
    await sleep(20);
    stopWatching();
    stopped = true;
    await sleep(300);
    expect(callCount).toBe(0);
  } finally {
    if (!stopped) {
      stopWatching();
    }
    rmSync(root, { recursive: true, force: true });
  }
});

test("returned stop function ends watching, so a later .md write does not call onChange", async () => {
  const root = makeWatchedFolder();
  let callCount = 0;
  let stopped = false;
  const stopWatching = watchNotes(root, {
    onChange: () => {
      callCount += 1;
    },
    delayMs: burstDelayMs,
    warn: () => {},
  });
  try {
    await sleep(100);
    stopWatching();
    stopped = true;
    await sleep(100);
    writeFileSync(join(root, "after-stop.md"), "# after stop");
    await sleep(300);
    expect(callCount).toBe(0);
  } finally {
    if (!stopped) {
      stopWatching();
    }
    rmSync(root, { recursive: true, force: true });
  }
});
