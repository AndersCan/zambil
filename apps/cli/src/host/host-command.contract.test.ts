import { describe, expect, test } from "vite-plus/test";
import type { CommandRunOptions } from "../command.ts";
import type { RepoFiles } from "@zambil/core/repo-file-access";
import { createServer } from "node:net";
import { join } from "node:path";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";
import { runHost } from "./host-command.ts";

const root = "/repo";
const sessionNote = "---\nhooks: session-start\n---\nA.\n";

interface HostRun {
  printed: { stdout: string; stderr: string };
  finished: Promise<number>;
  url: Promise<string>;
}

/** Starts `runHost` without awaiting it, and collects what it prints. `url` resolves once the printed url is seen. */
function startHost(args: string[], repoFiles: RepoFiles): HostRun {
  const printed = { stdout: "", stderr: "" };
  const listeners = new Set<() => void>();
  const output: CommandRunOptions["output"] = {
    write: (text: string) => {
      printed.stdout += text;
      for (const notify of listeners) notify();
    },
    error: (text: string) => {
      printed.stderr += text;
    },
  };
  const finished = runHost({
    args,
    config: { environment: { home: "/home/ada", workingFolder: "/" } },
    input: { readAll: () => Promise.reject(new Error("read standard input")) },
    output,
    now: new Date(2026, 10, 27),
    files: repoFiles,
  });
  const url = new Promise<string>((resolve) => {
    function check() {
      const match = /zambil host: (http:\/\/127\.0\.0\.1:\d+)/.exec(printed.stdout);
      if (match?.[1] !== undefined) {
        listeners.delete(check);
        resolve(match[1]);
      }
    }
    listeners.add(check);
    check();
  });
  return { printed, finished, url };
}

/** Waits for the printed url. If the host stops before printing one, the stop code or error is raised instead. */
async function urlOf(run: HostRun): Promise<string> {
  const outcome = await Promise.race([run.url, run.finished]);
  if (typeof outcome !== "string") {
    throw new Error(`host stopped before printing a url, with code ${outcome}`);
  }
  return outcome;
}

describe("runHost", () => {
  test("with --port 0 prints the url the host serves on", async () => {
    const files = memoryRepoFiles(root, { "a.md": sessionNote });
    const run = startHost(["--port", "0", "--repo", root], files);
    const url = await urlOf(run);
    expect(run.printed.stdout).toMatch(/^zambil host: http:\/\/127\.0\.0\.1:\d+/);
    expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    const response = await fetch(url);
    expect(response.status).toBeGreaterThan(0);
    process.emit("SIGINT");
    expect(await run.finished).toBe(0);
  });

  test("serves until SIGINT, then stops and returns 0", async () => {
    const files = memoryRepoFiles(root, { "a.md": sessionNote });
    const run = startHost(["--port", "0", "--repo", root], files);
    await urlOf(run);
    process.emit("SIGINT");
    expect(await run.finished).toBe(0);
  });

  test("serves until SIGTERM, then stops and returns 0", async () => {
    const files = memoryRepoFiles(root, { "a.md": sessionNote });
    const run = startHost(["--port", "0", "--repo", root], files);
    await urlOf(run);
    process.emit("SIGTERM");
    expect(await run.finished).toBe(0);
  });

  test("a port that is not a number returns 2 and prints the reason", async () => {
    const files = memoryRepoFiles(root, { "a.md": sessionNote });
    const run = startHost(["--port", "abc", "--repo", root], files);
    expect(await run.finished).toBe(2);
    expect(run.printed.stderr).toMatch(/\S/);
  });

  test("a port above 65535 returns 2 and prints the reason", async () => {
    const files = memoryRepoFiles(root, { "a.md": sessionNote });
    const run = startHost(["--port", "70000", "--repo", root], files);
    expect(await run.finished).toBe(2);
    expect(run.printed.stderr).toMatch(/\S/);
  });

  test("a --repo folder that does not exist returns 2 and prints the reason", async () => {
    const files = memoryRepoFiles(root, { "a.md": sessionNote });
    const run = startHost(["--port", "0", "--repo", join(root, "does-not-exist")], files);
    expect(await run.finished).toBe(2);
    expect(run.printed.stderr).toMatch(/\S/);
  });

  test("a port already in use returns 1 and prints the reason", async () => {
    const files = memoryRepoFiles(root, { "a.md": sessionNote });
    const blocker = createServer();
    await new Promise<void>((resolve) => blocker.listen(0, "127.0.0.1", () => resolve()));
    try {
      const address = blocker.address();
      if (address === null || typeof address === "string") {
        throw new Error("blocking server has no port");
      }
      const run = startHost(["--port", String(address.port), "--repo", root], files);
      expect(await run.finished).toBe(1);
      expect(run.printed.stderr).toMatch(/\S/);
    } finally {
      await new Promise<void>((resolve) => blocker.close(() => resolve()));
    }
  });

  test("the printed line is the url the host serves on", async () => {
    const files = memoryRepoFiles(root, { "a.md": sessionNote });
    const run = startHost(["--port", "0", "--repo", root], files);
    const url = await urlOf(run);
    expect(run.printed.stdout).toBe(`zambil host: ${url}\n`);
    process.emit("SIGINT");
    expect(await run.finished).toBe(0);
  });
});
