import { describe, expect, test } from "vite-plus/test";
import { checkCommand } from "../check/check-command.ts";
import { propertiesCommand } from "./properties-command.ts";
import { writeTestRepo } from "@zambil/core/write-test-repo";

const repoFiles = {
  "models.md": [
    "---",
    "description: Models.",
    "values: true",
    "---",
    "# Models",
    "",
    "## workhorse",
    "haiku",
    "",
  ].join("\n"),
  "team.md": '---\ndescription: Team.\nmodel: "[[models#workhorse]]"\nsize: 3\n---\nBody.\n',
};

interface RunOptions {
  args: string[];
}

async function run(command: typeof propertiesCommand, options: RunOptions) {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const code = await command.run({
    args: options.args,
    config: { environment: { home: "/home/ada", workingFolder: "/" } },
    input: { readAll: () => Promise.resolve("") },
    output: {
      write: (text: string) => stdout.push(text),
      error: (text: string) => stderr.push(text),
    },
    now: new Date(2026, 11, 15),
  });
  return { code, stdout: stdout.join(""), stderr: stderr.join("") };
}

describe("zambil properties", () => {
  test("prints the properties as JSON with the value link filled in", async () => {
    const root = await writeTestRepo(repoFiles);
    const result = await run(propertiesCommand, { args: ["team", "--repo", root] });
    expect(result).toEqual({
      code: 0,
      stdout: '{\n  "description": "Team.",\n  "model": "haiku",\n  "size": 3\n}\n',
      stderr: "",
    });
  });

  test("a misspelled key exits 1 with an empty stdout, and check warns and exits 0", async () => {
    const root = await writeTestRepo({
      ...repoFiles,
      "team.md": '---\ndescription: Team.\nmodel: "[[models#nope]]"\n---\nBody.\n',
    });
    const properties = await run(propertiesCommand, { args: ["team", "--repo", root] });
    const check = await run(checkCommand, { args: ["--repo", root] });
    expect({
      code: properties.code,
      stdout: properties.stdout,
      stderr: properties.stderr,
      checkCode: check.code,
      checkWarns: check.stdout.includes("`model`: [[models#nope]] points to no value"),
    }).toEqual({
      code: 1,
      stdout: "",
      stderr:
        'team.md: `model`: [[models#nope]] points to no value: [[models]] has no heading "nope"\n',
      checkCode: 0,
      checkWarns: true,
    });
  });

  test("broken YAML, an expired note and an unknown name exit 1", async () => {
    const root = await writeTestRepo({
      ...repoFiles,
      "broken.md": "---\ndescription: [unclosed\n---\n",
      "old.md": "---\ndescription: Old.\nexpires: 2020-01-01\n---\nOld.\n",
    });
    const results = [
      await run(propertiesCommand, { args: ["broken", "--repo", root] }),
      await run(propertiesCommand, { args: ["old", "--repo", root] }),
      await run(propertiesCommand, { args: ["tem", "--repo", root] }),
    ];
    expect(results.map((result) => result.code)).toEqual([1, 1, 1]);
    expect(results[1]?.stderr).toBe("[[[old]] expired on 2020-01-01]\n");
  });

  test("a tag and an alias written 1.10 keep the text, not 1.1", async () => {
    const root = await writeTestRepo({
      ...repoFiles,
      "version.md": "---\ndescription: Version.\ntags:\n  - 1.10\naliases: 1.10\n---\nBody.\n",
    });
    const result = await run(propertiesCommand, { args: ["version", "--repo", root] });
    expect({ code: result.code, stdout: result.stdout }).toEqual({
      code: 0,
      stdout:
        '{\n  "description": "Version.",\n  "tags": [\n    "1.10"\n  ],\n  "aliases": "1.10"\n}\n',
    });
  });

  test("a property written 1.10, a 20-digit integer or 0x1F keeps its text", async () => {
    const root = await writeTestRepo({
      ...repoFiles,
      "team-numbers.md":
        "---\ndescription: Numbers.\nversion: 1.10\nbig: 12345678901234567890\nhex: 0x1F\nname: x\n---\nBody.\n",
    });
    const result = await run(propertiesCommand, { args: ["team-numbers", "--repo", root] });
    expect({ code: result.code, stdout: result.stdout, stderr: result.stderr }).toEqual({
      code: 0,
      stdout:
        '{\n  "description": "Numbers.",\n  "version": "1.10",\n  "big": "12345678901234567890",\n  "hex": "0x1F",\n  "name": "x"\n}\n',
      stderr: "",
    });
  });

  test("an unknown flag or a repo that is not there exits 2", async () => {
    const root = await writeTestRepo(repoFiles);
    const results = [
      await run(propertiesCommand, { args: ["team", "--bogus", "--repo", root] }),
      await run(propertiesCommand, { args: ["team", "--repo", "/no/such/zambil/repo"] }),
    ];
    expect(results.map((result) => result.code)).toEqual([2, 2]);
    expect(results.map((result) => result.stdout)).toEqual(["", ""]);
  });

  test("no name or two names exit 2", async () => {
    const root = await writeTestRepo(repoFiles);
    const results = [
      await run(propertiesCommand, { args: ["--repo", root] }),
      await run(propertiesCommand, { args: ["team", "models", "--repo", root] }),
    ];
    expect(results.map((result) => result.code)).toEqual([2, 2]);
  });
});
