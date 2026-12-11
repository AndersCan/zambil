import { describe, expect, test } from "vite-plus/test";
import { mkdtemp, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { loadCommand } from "./load-command.ts";
import { tmpdir } from "node:os";
import { writeTestRepo } from "@zambil/core/write-test-repo";

interface RunLoadOptions {
  root: string;
  cacheHome: string;
}

interface LogLineOptions {
  root: string;
  note: string;
}

describe("loadCommand, usage log", () => {
  const now = new Date(2026, 10, 29);

  function runLoad(args: string[], options: RunLoadOptions) {
    const environment = {
      home: "/home/ada",
      workingFolder: "/",
      repo: options.root,
      cacheHome: options.cacheHome,
    };
    return loadCommand.run({
      args,
      config: { environment },
      input: { readAll: () => Promise.resolve("") },
      output: { write: () => {}, error: () => {} },
      now,
    });
  }

  function logLine(options: LogLineOptions): string {
    const entry = { at: now.toISOString(), repo: options.root, note: options.note, reason: "load" };
    return `${JSON.stringify(entry)}\n`;
  }

  test("logs the real name of a note, of its alias and of a heading of it, each with reason load", async () => {
    const root = await writeTestRepo({
      "today.md": "---\ndescription: The date.\nexpires: 2026-11-28\n---\nToday is 2026-11-27.\n",
      "deploy.md":
        "---\ndescription: Deploys.\naliases: [ship]\n---\nDeploy.\n\n## Steps\n\nRun it.\n",
    });
    const cacheHome = await mkdtemp(join(tmpdir(), "zambil-cache-"));
    const codes = [
      await runLoad(["deploy"], { root, cacheHome }),
      await runLoad(["ship"], { root, cacheHome }),
      await runLoad(["deploy#Steps"], { root, cacheHome }),
    ];
    const usage = await readFile(join(cacheHome, "zambil", "usage.jsonl"), "utf8");
    expect({ codes, usage }).toEqual({
      codes: [0, 0, 0],
      usage:
        logLine({ root, note: "deploy" }) +
        logLine({ root, note: "deploy" }) +
        logLine({ root, note: "deploy" }),
    });
  });

  test("logs nothing for an expired note without --expired, an unknown name or a missing heading", async () => {
    const root = await writeTestRepo({
      "today.md": "---\ndescription: The date.\nexpires: 2026-11-28\n---\nToday is 2026-11-27.\n",
      "deploy.md": "---\ndescription: Deploys.\n---\nDeploy.\n",
    });
    const cacheHome = await mkdtemp(join(tmpdir(), "zambil-cache-"));
    const codes = [
      await runLoad(["today"], { root, cacheHome }),
      await runLoad(["tody"], { root, cacheHome }),
      await runLoad(["deploy#Missing"], { root, cacheHome }),
    ];
    expect({
      codes,
      logged: existsSync(join(cacheHome, "zambil", "usage.jsonl")),
    }).toEqual({ codes: [0, 1, 1], logged: false });
  });

  test("logs an expired note that is read with --expired", async () => {
    const root = await writeTestRepo({
      "today.md": "---\ndescription: The date.\nexpires: 2026-11-28\n---\nToday is 2026-11-27.\n",
    });
    const cacheHome = await mkdtemp(join(tmpdir(), "zambil-cache-"));
    const code = await runLoad(["today", "--expired"], { root, cacheHome });
    const usage = await readFile(join(cacheHome, "zambil", "usage.jsonl"), "utf8");
    expect({ code, usage }).toEqual({ code: 0, usage: logLine({ root, note: "today" }) });
  });
});
