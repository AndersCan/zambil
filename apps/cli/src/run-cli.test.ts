import { harness } from "./harness.ts";
import { describe, expect, test } from "vite-plus/test";
import type { CliConfig } from "./config.ts";
import { commands } from "./commands.ts";
import { runCli } from "./run-cli.ts";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";
import type { RepoFiles } from "@zambil/core/repo-file-access";

const sampleRepo = "/sample-repo";
const sampleFiles = memoryRepoFiles(sampleRepo, {
  ".obsidian/app.json": "{}",
  ".trash/typescript-style.md":
    "An old copy in a hidden folder. zambil skips it, so its name does not collide.",
  "cache/refresh-today.md": [
    "---",
    "description: How to refresh the today note.",
    "---",
    "",
    "Run `date +%F` and save the output as the content of [[today]].",
  ].join("\n"),
  "cache/today.md": [
    "---",
    "description: The date of today.",
    "expires: 2026-11-28",
    'when-expired: "[[refresh-today]]"',
    "---",
    "",
    "Today is 2026-11-27.",
  ].join("\n"),
  "coding/typescript-style.md": [
    "---",
    "description: How to write TypeScript in my projects.",
    "aliases:",
    "  - ts-style",
    "tags:",
    "  - typescript",
    "hooks:",
    "  - subagent-start",
    "---",
    "",
    "Use `function` declarations and named exports. #style",
  ].join("\n"),
  "scripts/backup.md": [
    "---",
    "description: Back up the notes to a tar file.",
    "script: backup.sh",
    "run-with: bash",
    "---",
    "",
    "Pass the folder for the tar file as the first argument.",
  ].join("\n"),
  "scripts/backup.sh": '#!/usr/bin/env bash\ntar -czf "$1/notes.tar.gz" .\n',
  "session/welcome.md": [
    "---",
    "description: What to know at the start of every session.",
    "hooks: session-start",
    "---",
    "",
    "Read [[typescript-style]] before you write code.",
  ].join("\n"),
  "skills/release/SKILL.md": [
    "---",
    "name: release",
    "description: Release a package to npm. Use when the user asks for a release.",
    "---",
    "",
    "Follow the steps in [reference.md](reference.md).",
  ].join("\n"),
  "skills/release/reference.md": "A resource of the release skill. It is not a note.",
});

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

const checkUsage = [
  "Usage: zambil check [--repo <path>] [--harness claude-code|opencode|pi] [--duplicates]",
  "",
  "Report invalid notes and hook names that zambil never answers.",
  "It prints one line for each problem, with the path of the note. An error, such as two notes with the same name, sets the exit code to 1. A warning does not. With --duplicates, it also warns about pairs of notes with near-identical descriptions.",
  "",
  "Options:",
  "  --repo <path>     The folder of your configuration repo. Without it, zambil reads ZAMBIL_REPO, then its configuration file.",
  "  --harness <name>  The harness: claude-code (default) or opencode or pi.",
  "  --duplicates      Also warn about pairs of notes with near-identical descriptions. It uses the model for similar notes, and does not download it.",
  "  -h, --help        Print this help.",
  "",
].join("\n");

/** The commands whose help this file checks against the options that they accept: every command. */
const documentedCommands = Object.keys(commands);

interface SectionOptions {
  heading: string;
}

/** The command names in the block of the help under the heading. */
function namesUnder(text: string, options: SectionOptions): string[] {
  const lines = text.split("\n");
  const start = lines.indexOf(options.heading) + 1;
  const end = lines.indexOf("", start);
  const names: string[] = [];
  for (const line of lines.slice(start, end)) names.push(line.trim().split(" ")[0] ?? "");
  return names;
}

describe("runCli", () => {
  test("lists the notes of the sample repo and marks an expired note", async () => {
    const after = await run(["list", "--repo", sampleRepo], {
      now: new Date(2026, 10, 28),
      files: sampleFiles,
    });
    expect(after).toEqual({
      code: 0,
      stdout: [
        "NAME              KIND    PATH                        DESCRIPTION",
        "refresh-today     note    cache/refresh-today.md      How to refresh the today note.",
        "today             note    cache/today.md              (expired) The date of today.",
        "typescript-style  note    coding/typescript-style.md  How to write TypeScript in my projects.",
        "backup            script  scripts/backup.md           Back up the notes to a tar file.",
        "welcome           note    session/welcome.md          What to know at the start of every session.",
        "release           skill   skills/release/SKILL.md     Release a package to npm. Use when the user asks for a release.",
        "",
      ].join("\n"),
      stderr: "",
    });
  });

  test("points to check, with the same --repo, when the repo has problems", async () => {
    const files = memoryRepoFiles("/repo", { "my notes/a/same.md": "", "my notes/b/same.md": "" });
    const listed = await run(["list", "--repo", "/repo/my notes"], { files });
    expect(listed.stderr).toBe(
      "The repo has problems. Run `zambil check --repo '/repo/my notes'` to see them.\n",
    );
  });

  test("checks the sample repo and finds no problems", async () => {
    expect(await run(["check", "--repo", sampleRepo], { files: sampleFiles })).toEqual({
      code: 0,
      stdout: "6 notes, no problems.\n",
      stderr: "",
    });
  });

  test("finds the repo from ZAMBIL_REPO", async () => {
    const config = { environment: { home: "/home/ada", workingFolder: "/", repo: sampleRepo } };
    const checked = await run(["check"], { config, files: sampleFiles });
    expect(checked.code).toBe(0);
  });

  test("tells the user to run zambil init when no repo is set", async () => {
    expect(await run(["list"])).toEqual({
      code: 2,
      stdout: "",
      stderr: [
        "zambil does not know where your configuration repo is.",
        "Run `zambil init` to set up zambil.",
        'Or write {"repo": "<path>"} to /nowhere/zambil/config.json, set ZAMBIL_REPO=<path>, or add --repo <path> to the command.',
        "",
      ].join("\n"),
    });
  });

  test("says in plain words that the repo is missing or a file, and where the path came from", async () => {
    const files = memoryRepoFiles("/repo", { "notes.md": "" });
    const missing = await run(["list", "--repo", "/repo/gone"], { files });
    const file = await run(["check", "--repo", "/repo/notes.md"], { files });
    const environment = { home: "/home/ada", workingFolder: "/", repo: "/repo/gone" };
    const fromVariable = await run(["list"], { config: { environment }, files });
    expect([missing, file, fromVariable]).toEqual([
      {
        code: 2,
        stdout: "",
        stderr: `The configuration repo /repo/gone does not exist.\nThe path comes from --repo "/repo/gone". Fix the path, or create the folder.\n`,
      },
      {
        code: 2,
        stdout: "",
        stderr: `The configuration repo /repo/notes.md is not a folder.\nThe path comes from --repo "/repo/notes.md". Fix the path.\n`,
      },
      {
        code: 2,
        stdout: "",
        stderr: `The configuration repo /repo/gone does not exist.\nThe path comes from ZAMBIL_REPO="/repo/gone". Fix ZAMBIL_REPO, or unset it and run \`zambil init\`.\n`,
      },
    ]);
  });

  test("says how to create the first note when the repo is empty", async () => {
    const files = memoryRepoFiles("/repo", {});
    const results = await Promise.all(
      [["list"], ["check"], ["search", "deploy"]].map((args) =>
        run([...args, "--repo", "/repo"], { files }),
      ),
    );
    const hint = [
      "The repo /repo has no notes yet. A note is a Markdown file in that folder.",
      "To create the first one, write the file in your editor, or run:",
      "  printf '%s\\n' '---' 'description: How I like my code reviewed.' '---' 'Point out bugs first.' | zambil save code-review --no-expires --repo /repo",
      `To add it with z:code-review in a ${harness.name} prompt, run zambil install once, then type z:code-review in that prompt.`,
      "",
    ].join("\n");
    expect(results).toEqual([
      { code: 0, stdout: hint, stderr: "" },
      { code: 0, stdout: `0 notes, no problems.\n${hint}`, stderr: "" },
      { code: 0, stdout: hint, stderr: "" },
    ]);
  });

  test("starts the help with how to get started, and lists the agent commands apart", async () => {
    const agentHeading = "Commands that the agent and its hooks run. You do not need to run them:";
    const bare = await run([]);
    const help = await run(["help"]);
    const helpHelp = await run(["help", "help"]);
    expect({
      same: bare.stdout === help.stdout && helpHelp.stdout === help.stdout,
      code: help.code,
      top: help.stdout.split("\n").slice(0, 8),
      user: namesUnder(help.stdout, { heading: "Commands:" }),
      agent: namesUnder(help.stdout, { heading: agentHeading }),
    }).toEqual({
      same: true,
      code: 0,
      top: [
        `zambil adds the notes of your configuration repo, a folder of Markdown notes, to your ${harness.name} sessions.`,
        "",
        "Usage: zambil <command> [options]",
        "",
        "Get started:",
        `  1. Run \`zambil init\` to create your configuration repo and connect it to ${harness.name}.`,
        "  2. Run `zambil list` to see your notes.",
        `  3. Type z:<name> in a ${harness.name} prompt to add the note <name> to it.`,
      ],
      user: Object.keys(commands).filter((name) => name !== "hook" && name !== "save-guide"),
      agent: ["hook", "save-guide"],
    });
  });

  test("prints the usage and options of one command in every form", async () => {
    const usages = [
      ["check", "--help"],
      ["help", "check"],
      ["--repo", "x", "check", "-h"],
      ["--repo", "help", "help", "check"],
    ];
    const printed = await Promise.all(usages.map((args) => run(args)));
    expect(printed).toEqual(usages.map(() => ({ code: 0, stdout: checkUsage, stderr: "" })));
  });

  test("names the same options in the usage line, the help and the parser of each command", async () => {
    const results = await Promise.all(
      documentedCommands.map(async (name) => {
        const help = await run([name, "--help"]);
        const refused = await run([name, "--qqqqqqqq"]);
        const [usage = ""] = help.stdout.split("\n\n");
        const [, options = ""] = help.stdout.split("\nOptions:\n");
        const accepted = refused.stderr.split("\n")[0]?.split(" It takes ")[1] ?? "";
        return { name, usage, options, accepted };
      }),
    );
    const mismatched: string[] = [];
    for (const { name, usage, options, accepted } of results) {
      const usageFlags = new Set([...(usage.match(/--[a-z-]+/g) ?? []), "--help"]);
      const helpFlags = new Set(
        options
          .match(/^ {2}(?:-[a-z], )?--[a-z-]+/gm)
          ?.map((row) => row.replace(/^.*?(--[a-z-]+)$/, "$1")),
      );
      const parserFlags = new Set(accepted.match(/--[a-z-]+/g));
      const isSame = usageFlags.symmetricDifference(helpFlags).size === 0;
      const isAccepted = helpFlags.symmetricDifference(parserFlags).size === 0;
      if (!isSame || !isAccepted) mismatched.push(name);
    }
    expect(mismatched).toEqual([]);
  });

  test("reads help as the first word or a flag, and as search text after the command", async () => {
    const afterRepo = await run(["--repo", "x", "help"]);
    const inText = await run(["search", "help", "me", "rebase"]);
    const afterDashes = await run(["search", "--", "--help"]);
    const firstLines = [afterRepo, inText, afterDashes].map(
      (result) => result.stdout.split("\n")[0],
    );
    const errors = [inText, afterDashes].map((result) => result.stderr.split("\n")[0]);
    expect({ firstLines, errors }).toEqual({
      firstLines: [
        `zambil adds the notes of your configuration repo, a folder of Markdown notes, to your ${harness.name} sessions.`,
        "",
        "",
      ],
      errors: [
        "zambil does not know where your configuration repo is.",
        "zambil does not know where your configuration repo is.",
      ],
    });
  });

  test("shows the configuration file that zambil really reads in the help", async () => {
    const help = await run(["--help"]);
    expect(help.stdout.split("\n").at(-3)).toBe(
      "zambil finds your configuration repo from --repo, then ZAMBIL_REPO, then /nowhere/zambil/config.json.",
    );
  });

  test("prints the version, also before a command", async () => {
    const results = await Promise.all(
      [["--version"], ["--version", "list"], ["--repo", "x", "--version"]].map((args) => run(args)),
    );
    const shown = results.map((result) => ({
      ...result,
      stdout: result.stdout.replace(/\d+\.\d+\.\d+(?: \(commit [0-9a-f]+\))?/, "<version>"),
    }));
    const version = { code: 0, stdout: "zambil <version>\n", stderr: "" };
    expect(shown).toEqual([version, version, version]);
  });

  test("answers a mistyped or unknown command in two lines, also for help", async () => {
    const typed = [
      ["lsit"],
      ["hepl"],
      ["deploy"],
      ["help", "lst"],
      ["deploy", "--help"],
      ["--repo", "x", "lst"],
    ];
    const results = await Promise.all(typed.map((args) => run(args)));
    const seeHelp = "Run `zambil help` to see every command.\n";
    function refused(stderr: string) {
      return { code: 2, stdout: "", stderr: `${stderr}\n${seeHelp}` };
    }
    expect(results).toEqual([
      refused('zambil has no command "lsit". Did you mean `zambil list`?'),
      refused('zambil has no command "hepl". Did you mean `zambil help`?'),
      refused('zambil has no command "deploy".'),
      refused('zambil has no command "lst". Did you mean `zambil help list`?'),
      refused('zambil has no command "deploy".'),
      refused('zambil has no command "lst". Did you mean `zambil list`?'),
    ]);
  });

  test("rejects a flag before the command and an unknown option", async () => {
    const flagFirst = await run(["--repo", "/my notes", "list"]);
    const repoNamedList = await run(["--repo", "list", "check"]);
    const unknownFlag = await run(["--bogus"]);
    const option = await run(["list", "--bogus"]);
    const typo = await run(["uninstall", "--hlep"]);
    expect([flagFirst, repoNamedList, unknownFlag, option, typo]).toEqual([
      { code: 2, stdout: "", stderr: "Put the command first: zambil list --repo '/my notes'\n" },
      { code: 2, stdout: "", stderr: "Put the command first: zambil check --repo list\n" },
      {
        code: 2,
        stdout: "",
        stderr: 'zambil has no option "--bogus".\nRun `zambil help` to see every command.\n',
      },
      {
        code: 2,
        stdout: "",
        stderr: [
          'This command has no option "--bogus". It takes --repo, --all, --tag and --help.',
          'If "--bogus" is not meant as an option, write -- before it, after the other options.',
          "Usage: zambil list [<text>] [--tag <tag>] [--all] [--repo <path>]",
          "",
        ].join("\n"),
      },
      {
        code: 2,
        stdout: "",
        stderr:
          'This command has no option "--hlep". Did you mean `--help`?\nUsage: zambil uninstall [--repo <path>] [--harness claude-code|opencode|pi]\n',
      },
    ]);
  });
});
