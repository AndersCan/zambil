import { basename, dirname } from "node:path";
import { describe, expect, test } from "vite-plus/test";
import { loadCommand } from "./load-command.ts";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";

const root = "/repo";

async function load(args: string[]) {
  const files = memoryRepoFiles(root, {
    "today.md": "---\ndescription: The date.\nexpires: 2026-11-28\n---\nToday is 2026-11-27.\n",
  });
  const printed = { stdout: "", stderr: "" };
  const output = {
    write: (text: string) => {
      printed.stdout += text;
    },
    error: (text: string) => {
      printed.stderr += text;
    },
  };
  const environment = { home: "/home/ada", workingFolder: "/", repo: root };
  const code = await loadCommand.run({
    args,
    config: { environment },
    input: { readAll: () => Promise.resolve("") },
    output,
    now: new Date(2026, 10, 29),
    files,
  });
  return { code, ...printed };
}

describe("loadCommand", () => {
  test("warns about an expired note, reads it with --expired and fails for an unknown name", async () => {
    const warned = await load(["today"]);
    const read = await load(["today", "--expired"]);
    const unknown = await load(["tody"]);
    const usage = await load([]);
    expect({
      warned: [warned.code, warned.stdout.split("\n")[3]],
      read: [read.code, read.stdout.split("\n").at(-3)],
      unknown,
      usage: usage.code,
    }).toEqual({
      warned: [
        0,
        "You can skip this note. To read [[today]] anyway, run `zambil load today --expired`.",
      ],
      read: [0, "Today is 2026-11-27."],
      unknown: {
        code: 1,
        stdout:
          'Warning: zambil cannot show "tody", because no note has the name "tody" (did you mean "today"?).\n',
        stderr: "",
      },
      usage: 2,
    });
  });

  test("prints the content of a note, a skill with its folder and an agent, and how to run a script", async () => {
    const files = memoryRepoFiles(root, {
      "plain.md": "Plain text.\n",
      "skills/release/SKILL.md":
        "---\ndescription: Release.\nhooks:\n  PreToolUse: []\n---\nStep one.\n",
      "reviewer.md": "---\nagent: true\ndescription: Reviews.\n---\nReview with care.\n",
      "backup.md": "---\nscript: backup.sh\n---\nPass a folder.\n",
      "backup.sh": "echo SCRIPT-SOURCE\n",
    });
    const printed: string[] = [];
    const output = { write: (text: string) => printed.push(text), error: () => 0 };
    const config = { environment: { home: "/home/ada", workingFolder: "/", repo: root } };
    const input = { readAll: () => Promise.resolve("") };
    const names = ["plain", "release", "reviewer", "backup"];
    await Promise.all(
      names.map((name) =>
        Promise.resolve(
          loadCommand.run({ args: [name], config, input, output, now: new Date(), files }),
        ),
      ),
    );
    expect(printed).toEqual([
      '<zambil-note name="plain" kind="note" path="plain.md">\nPlain text.\n</zambil-note>\n',
      `<zambil-note name="release" kind="skill" path="skills/release/SKILL.md">\nDescription: Release.\nPaths in it are relative to ${root}/skills/release.\n\nStep one.\n</zambil-note>\n`,
      '<zambil-note name="reviewer" kind="agent" path="reviewer.md">\nDescription: Reviews.\n\nReview with care.\n</zambil-note>\n',
      `<zambil-note name="backup" kind="script" path="backup.md">\nThe script is ${root}/backup.sh. Run it with \`${root}/backup.sh\`.\n\nPass a folder.\n</zambil-note>\n`,
    ]);
  });

  test("prints the full path of a relative --repo in the commands that it prints", async () => {
    const files = memoryRepoFiles(root, { "a.md": "[[b c]]", "b c.md": "B." });
    const printed: string[] = [];
    const output = { write: (text: string) => printed.push(text), error: () => 0 };
    await loadCommand.run({
      args: ["a", "--repo", basename(root)],
      config: { environment: { home: "/home/ada", workingFolder: dirname(root) } },
      input: { readAll: () => Promise.resolve("") },
      output,
      now: new Date(),
      files,
    });
    expect(printed.join("").split("\n").at(-3)).toBe(
      `- [[b c]]: It has no description. To read [[b c]], run \`zambil load 'b c' --repo ${root}\`.`,
    );
  });
});
