import { describe, expect, test } from "vite-plus/test";
import { checkCommand } from "./check-command.ts";
import { loadCommand } from "../load/load-command.ts";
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
    "## top-tier",
    "opus",
    "or fable",
    "",
  ].join("\n"),
  "team.md":
    "---\ndescription: Team.\n---\nSpawn a [[models#workhorse]] team; [[models#top-tier]] judges; ask [[models#nope]].\n",
};

interface RunOptions {
  args: string[];
}

async function run(command: typeof checkCommand, options: RunOptions) {
  const printed: string[] = [];
  const output = {
    write: (text: string) => printed.push(text),
    error: (text: string) => printed.push(text),
  };
  const code = await command.run({
    args: options.args,
    config: { environment: { home: "/home/ada", workingFolder: "/" } },
    input: { readAll: () => Promise.resolve("") },
    output,
    now: new Date(2026, 11, 15),
  });
  return { code, printed: printed.join("") };
}

describe("values notes", () => {
  test("load puts a value in place of its link, and lists a bad value and a missing key with a warning", async () => {
    const root = await writeTestRepo(repoFiles);
    const result = await run(loadCommand, { args: ["team", "--repo", root] });
    expect(result).toEqual({
      code: 0,
      printed: [
        '<zambil-note name="team" kind="note">',
        "Description: Team.",
        "",
        'Spawn a <zambil-value from="models#workhorse">haiku</zambil-value> team; [[models#top-tier]] judges; ask [[models#nope]].',
        "",
        "Links:",
        '- [[models#top-tier]]: Warning: heading "top-tier" has 2 lines; a value is one line of text.',
        '- [[models#nope]]: Warning: [[models]] has no heading "nope".',
        "</zambil-note>",
        "",
      ].join("\n"),
    });
  });

  test("check reports a key with a bad value and a link to a missing key", async () => {
    const root = await writeTestRepo(repoFiles);
    const result = await run(checkCommand, { args: ["--repo", root] });
    expect(result).toEqual({
      code: 1,
      printed: [
        'models.md: error: heading "top-tier" has 2 lines; a value is one line of text',
        'team.md: warning: [[models#nope]] points to no value: [[models]] has no heading "nope"',
        "1 error and 1 warning in 2 notes.",
        "",
      ].join("\n"),
    });
  });
});

describe("value links in properties", () => {
  test("check warns about a misspelled key in a property, and exits 0", async () => {
    const root = await writeTestRepo({
      "models.md": "---\ndescription: Models.\nvalues: true\n---\n## workhorse\nhaiku\n",
      "team.md": '---\ndescription: Team.\nmodel: "[[models#nope]]"\n---\nSpawn a team.\n',
    });
    const result = await run(checkCommand, { args: ["--repo", root] });
    expect(result).toEqual({
      code: 0,
      printed: [
        'team.md: warning: `model`: [[models#nope]] points to no value: [[models]] has no heading "nope"',
        "0 errors and 1 warning in 2 notes.",
        "",
      ].join("\n"),
    });
  });
});
