import { describe, expect, test } from "vite-plus/test";
import type { CliConfig } from "./config.ts";
import { runCli } from "./run-cli.ts";
import type { RepoFiles } from "@zambil/core/repo-file-access";
import { writeTestRepo } from "@zambil/core/write-test-repo";

interface RunOptions {
  config?: CliConfig;
  now?: Date;
  files?: RepoFiles;
}

async function run(args: string[], options: RunOptions = {}) {
  const printed = { stdout: "", stderr: "" };
  const output = {
    write: (text: string) => {
      printed.stdout += text;
    },
    error: (text: string) => {
      printed.stderr += text;
    },
  };
  const config = options.config ?? {
    environment: { home: "/home/ada", workingFolder: "/", configHome: "/nowhere" },
  };
  const input = { readAll: () => Promise.resolve("") };
  const now = options.now ?? new Date(2026, 10, 27);
  const files = options.files === undefined ? {} : { files: options.files };
  const code = await runCli(args, { config, input, output, now, ...files });
  return { code, ...printed };
}

describe("runCli", () => {
  test("explains how the configuration file reads a relative path and a $HOME path", async () => {
    const written = ["notes", "$HOME/notes"];
    const results = await Promise.all(
      written.map(async (path) => {
        const configHome = await writeTestRepo({
          "zambil/config.json": JSON.stringify({ repo: path }),
        });
        const environment = { home: "/home/ada", workingFolder: "/", configHome };
        const result = await run(["list"], { config: { environment } });
        return result.stderr.replaceAll(configHome, "<config>");
      }),
    );
    expect(results).toEqual([
      [
        "The configuration repo <config>/zambil/notes does not exist.",
        'The path comes from "repo": "notes" in <config>/zambil/config.json.',
        "zambil reads a relative path from the folder of that file. Write a path that starts with ~/ or /.",
        "Fix the path in that file, or run `zambil init` to set up zambil.",
        "",
      ].join("\n"),
      [
        "The configuration repo <config>/zambil/$HOME/notes does not exist.",
        'The path comes from "repo": "$HOME/notes" in <config>/zambil/config.json.',
        "zambil does not expand $HOME or other variables in that file. Write a path that starts with ~/ or /.",
        "Fix the path in that file, or run `zambil init` to set up zambil.",
        "",
      ].join("\n"),
    ]);
  });
});
