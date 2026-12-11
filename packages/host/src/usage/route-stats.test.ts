import { expect, test } from "vite-plus/test";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { loadRepo } from "@zambil/core/load-repo";
import type { HostUsage } from "../server/host-types.ts";
import type { UsageEntry } from "@zambil/core/usage-entry";
import { noteUsageText, statsBody } from "./route-stats.ts";
import { writeTestRepo } from "@zambil/core/write-test-repo";

const files: Record<string, string> = {
  "cache/refresh.md": "---\ndescription: Refresh.\n---\nRefresh body.\n",
  "ops/deploy.md": "---\ndescription: Deploy.\n---\nDeploy body.\n",
};
const now = new Date("2026-12-11T12:00:00Z");
function sizeOf(): ReturnType<HostUsage["sizeOf"]> {
  return { words: 3, tokens: 2 };
}

async function loadedRepo(): Promise<ConfigurationRepo> {
  const root = await writeTestRepo(files);
  const loaded = loadRepo(root);
  if (!loaded.ok) throw new Error(`loadRepo failed: ${loaded.error.message}`);
  return loaded.value;
}

interface EntryOptions {
  repo: string;
  at: string;
}

function entryOf(note: string, options: EntryOptions): UsageEntry {
  return { at: options.at, repo: options.repo, note, reason: "load" };
}

/** The note names and use counts of a stats body's rows, in the order written. */
function rowsOf(body: string): [string, string][] {
  const rowPattern = /<tr><td><a href="[^"]*">([^<]*)<\/a><\/td><td>(\d+)<\/td>/g;
  return [...body.matchAll(rowPattern)].map((match) => [match[1] ?? "", match[2] ?? ""]);
}

test("statsBody lists the most recently used note first and ignores entries of another repo", async () => {
  const repo = await loadedRepo();
  const usage: HostUsage = {
    entries: [
      entryOf("deploy", { repo: repo.root, at: "2026-12-10T09:00:00.000Z" }),
      entryOf("refresh", { repo: repo.root, at: "2026-12-11T09:00:00.000Z" }),
      entryOf("deploy", { repo: "/elsewhere", at: "2026-12-11T11:00:00.000Z" }),
    ],
    sizeOf,
  };
  const body = statsBody({ repo, now, usage });
  expect(rowsOf(body)).toStrictEqual([
    ["refresh", "1"],
    ["deploy", "1"],
  ]);
});

test("noteUsageText gives the size when loaded and the usage line of the note", async () => {
  const repo = await loadedRepo();
  const usage: HostUsage = {
    entries: [entryOf("deploy", { repo: repo.root, at: "2026-12-11T11:00:00.000Z" })],
    sizeOf,
  };
  const deploy = repo.notes.find((note) => note.name === "deploy");
  if (deploy === undefined) throw new Error("deploy note missing");
  const text = noteUsageText(deploy, { repo, now, usage });
  expect(text).toStrictEqual({
    size: "3 words, ~2 tokens when loaded",
    usage: "used 1 time (load 1), last used 1 h ago",
  });
});

test("noteUsageText says never used or offered for a note without entries", async () => {
  const repo = await loadedRepo();
  const usage: HostUsage = { entries: [], sizeOf };
  const refresh = repo.notes.find((note) => note.name === "refresh");
  if (refresh === undefined) throw new Error("refresh note missing");
  const text = noteUsageText(refresh, { repo, now, usage });
  expect(text).toStrictEqual({
    size: "3 words, ~2 tokens when loaded",
    usage: "never used or offered",
  });
});
