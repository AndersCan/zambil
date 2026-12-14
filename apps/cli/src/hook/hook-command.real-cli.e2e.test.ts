import { describe, expect, test } from "vite-plus/test";
import { tmpdir } from "node:os";
import { mkdir, mkdtemp, symlink, writeFile } from "node:fs/promises";
import { realHome } from "../config.ts";
import type { CliConfig } from "../config.ts";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { harness } from "../harness.ts";
import { hookCommand } from "./hook-command.ts";
import type { HookName } from "@zambil/core/harness";
import { join } from "node:path";
import { openNoteSearch } from "@zambil/embed/open-note-search";
import { writeTestRepo } from "@zambil/core/write-test-repo";
const main = fileURLToPath(new URL("../main.ts", import.meta.url));

interface HookRunOptions {
  stdin: string;
  repo: string | undefined;
  claudeConfigFolder?: string;
  cacheHome?: string;
}

async function runHook(args: string[], options: HookRunOptions) {
  const printed = { stdout: "", stderr: "" };
  const output = {
    write: (text: string) => {
      printed.stdout += text;
    },
    error: (text: string) => {
      printed.stderr += text;
    },
  };
  const cacheHome = options.cacheHome ?? (await mkdtemp(join(tmpdir(), "zambil-cache-")));
  const environment = { home: "/home/ada", workingFolder: "/", configHome: "/nowhere", cacheHome };
  const withRepo =
    options.repo === undefined ? environment : { ...environment, repo: options.repo };
  const config: CliConfig = { environment: withRepo };
  if (options.claudeConfigFolder !== undefined) {
    config.variables = { CLAUDE_CONFIG_DIR: options.claudeConfigFolder };
  }
  const code = await hookCommand.run({
    args,
    config,
    input: { readAll: () => Promise.resolve(options.stdin) },
    output,
    now: new Date(2026, 10, 27),
  });
  return { code, ...printed };
}

/** A folder of the default harness, whose settings run `zambil hook` at these zambil hooks. */
async function writeClaudeFolder(hooks: HookName[]): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), "zambil-claude-"));
  const settings = harness.connect({}, { command: "zambil hook", hooks });
  if (!settings.ok) throw new Error(settings.error);
  await writeFile(join(folder, "settings.json"), JSON.stringify(settings.value));
  return folder;
}

const ids = { session_id: "s1", cwd: "/home/ada/shop" };

function prompt(text: string): string {
  return JSON.stringify({ ...ids, hook_event_name: "UserPromptSubmit", prompt: text });
}

function inFolder(cwd: string): string {
  return JSON.stringify({ hook_event_name: "UserPromptSubmit", prompt: "Hi", cwd });
}

function noteNames(stdout: string): string[] {
  const matches = stdout.matchAll(/<zambil-note name=\\"(?<name>\w+)\\"/g);
  return [...matches].map((match) => match.groups?.name ?? "");
}

const userPrompt = JSON.stringify({ hook_event_name: "UserPromptSubmit", prompt: "Hi" });

const sessionStart = JSON.stringify({
  session_id: "s1",
  transcript_path: "/home/ada/.claude/projects/s1.jsonl",
  cwd: "/home/ada/shop",
  hook_event_name: "SessionStart",
  source: "startup",
});

describe("hookCommand", () => {
  test("exits with 0 and reports on standard error for bad input, no repo and a wrong option", async () => {
    const repo = await writeTestRepo({ "a.md": "---\nhooks: session-start\n---\nA.\n" });
    const results = await Promise.all([
      runHook([], { stdin: "not json", repo }),
      runHook([], { stdin: userPrompt, repo: undefined }),
      runHook([], { stdin: userPrompt, repo: "/no/such/repo" }),
      runHook(["--bogus"], { stdin: sessionStart, repo }),
      runHook([], { stdin: JSON.stringify({ hook_event_name: "Notification" }), repo: undefined }),
    ]);
    const summary = results.map((result) => [
      result.code,
      result.stdout,
      result.stderr.split("\n")[0],
    ]);
    expect(summary).toEqual([
      [
        0,
        "",
        `zambil hook: the input is not JSON: Unexpected token 'o', "not json" is not valid JSON`,
      ],
      [0, "", "zambil hook: zambil does not know where your configuration repo is."],
      [0, "", "zambil hook: The configuration repo /no/such/repo does not exist."],
      [
        0,
        "",
        'zambil hook: This command has no option "--bogus". It takes --repo, --harness and --help.',
      ],
      [0, "", ""],
    ]);
  });

  test("runs as a program: reads the payload on standard input and prints the hook JSON", async () => {
    const repo = await writeTestRepo({ "a.md": "---\nhooks: session-start\n---\nA.\n" });
    const claude = await writeClaudeFolder(["session-start", "prompt", "subagent-start"]);
    const stdout = execFileSync(main, ["hook", "--repo", repo], {
      input: sessionStart,
      encoding: "utf8",
      env: {
        ...process.env,
        CLAUDE_CONFIG_DIR: claude,
        XDG_CACHE_HOME: await mkdtemp(join(tmpdir(), "zambil-cache-")),
      },
    });
    expect(JSON.parse(stdout)).toEqual({
      hookSpecificOutput: {
        hookEventName: "SessionStart",
        additionalContext: [
          '<zambil-note name="a" kind="note" reason="session-start" path="a.md">',
          "A.",
          "</zambil-note>",
        ].join("\n"),
      },
    });
  });

  test("warns the user once at session start about a broken setup, and still exits with 0", async () => {
    const repo = await writeTestRepo({
      "a.md": "---\ndescription: Shell.\nhooks: [session-start, subagent-start]\n---\nA.\n",
    });
    const claudeConfigFolder = await writeClaudeFolder([
      "session-start",
      "prompt",
      "subagent-start",
    ]);
    const withoutSubagents = await writeClaudeFolder(["session-start", "prompt"]);
    const compact = JSON.stringify({ hook_event_name: "SessionStart", source: "compact" });
    const missing = { repo: "/no/such/repo", claudeConfigFolder };
    const results = await Promise.all([
      runHook([], { stdin: sessionStart, ...missing }),
      runHook([], { stdin: compact, ...missing }),
      runHook([], { stdin: sessionStart, repo, claudeConfigFolder: withoutSubagents }),
    ]);
    const [moved, compacted, unhooked] = results.map((result) => ({
      code: result.code,
      stdout: result.stdout === "" ? "" : JSON.parse(result.stdout),
    }));
    expect({
      moved,
      compacted,
      unhooked: { code: unhooked?.code, message: unhooked?.stdout.systemMessage },
    }).toEqual({
      moved: {
        code: 0,
        stdout: {
          systemMessage:
            "zambil: The configuration repo /no/such/repo does not exist. No note reaches this session. Run zambil doctor to see the fix.",
        },
      },
      compacted: { code: 0, stdout: "" },
      unhooked: {
        code: 0,
        message: expect.stringContaining(
          "zambil: The notes for subagent-start do not reach the agent, because no zambil hook runs there.",
        ),
      },
    });
  });

  test("does not warn that the session start hook is missing when the session start itself runs", async () => {
    const repo = await writeTestRepo({
      "a.md": "---\ndescription: Shell.\nhooks: session-start\n---\nA.\n",
    });
    const claudeConfigFolder = await writeClaudeFolder(["prompt"]);
    const result = await runHook([], { stdin: sessionStart, repo, claudeConfigFolder });
    expect({ code: result.code, warning: JSON.parse(result.stdout).systemMessage }).toEqual({
      code: 0,
      warning:
        "zambil: Similar notes are off, because the model is missing. Run zambil doctor to see the fix.",
    });
  });

  test("adds a note once in each context window, a z:<name> each time, and all notes again after a compact", async () => {
    const repo = await writeTestRepo({
      "a.md": "---\nhooks: [prompt]\n---\nA.\n",
      "b.md": "B.\n",
      "s.md": "---\nhooks: [session-start]\n---\nS.\n",
    });
    const cacheHome = await mkdtemp(join(tmpdir(), "zambil-cache-"));
    const claudeConfigFolder = await writeClaudeFolder([
      "session-start",
      "prompt",
      "subagent-start",
    ]);
    const compact = JSON.stringify({ ...ids, hook_event_name: "SessionStart", source: "compact" });
    const subagentStart = JSON.stringify({
      ...ids,
      agent_id: "agent2",
      hook_event_name: "SubagentStart",
    });
    const payloads = [
      prompt("Hi"),
      prompt("Hi"),
      prompt("Use z:b"),
      prompt("Use z:b"),
      compact,
      prompt("Hi"),
      subagentStart,
    ];
    const names: string[][] = [];
    // Each hook reads the file that the hook before it wrote, so they run in order.
    for (const stdin of payloads) {
      const result = await runHook([], { stdin, repo, claudeConfigFolder, cacheHome });
      names.push(noteNames(result.stdout));
    }
    const withoutSession = JSON.stringify({ hook_event_name: "UserPromptSubmit", prompt: "Hi" });
    // Both hooks share one cache folder, and the second must not read what the first wrote.
    for (const stdin of [withoutSession, withoutSession]) {
      const result = await runHook([], { stdin, repo, claudeConfigFolder, cacheHome });
      names.push(noteNames(result.stdout));
    }
    expect(names).toEqual([["a"], [], ["b"], ["b"], ["s"], ["a"], [], ["a"], ["a"]]);
  });

  test("adds a note with projects only in a folder of that git repo", async () => {
    const repo = await writeTestRepo({
      "shop.md": "---\nhooks: prompt\nprojects: webshop\n---\nShop.\n",
      "all.md": "---\nhooks: prompt\n---\nAll.\n",
    });
    const projects = await mkdtemp(join(tmpdir(), "zambil-projects-"));
    await mkdir(join(projects, "webshop", ".git"), { recursive: true });
    await mkdir(join(projects, "webshop", "src"));
    const results = await Promise.all([
      runHook([], { stdin: inFolder(join(projects, "webshop", "src")), repo }),
      runHook([], { stdin: inFolder(join(projects, "blog")), repo }),
      runHook([], { stdin: userPrompt, repo }),
    ]);
    expect(results.map((result) => noteNames(result.stdout))).toEqual([
      ["all", "shop"],
      ["all"],
      ["all"],
    ]);
  });
});

describe("zambil hook, similar notes on standard error", () => {
  test("names the missing model and the index command, and still adds the other notes", async () => {
    const repo = await writeTestRepo({
      "deploy.md": "---\ndescription: Deploys the shop.\n---\nDeploy.\n",
      "all.md": "---\nhooks: prompt\n---\nAll.\n",
    });
    const result = await runHook([], { stdin: prompt("deploy the shop"), repo });
    expect({
      code: result.code,
      names: noteNames(result.stdout),
      stderr: result.stderr.replace(
        /the model .* is missing or incomplete in .*\. Run/,
        "the model is missing. Run",
      ),
    }).toEqual({
      code: 0,
      names: ["all"],
      stderr: "zambil hook: no similar notes, because the model is missing. Run `zambil index`.\n",
    });
  });

  test(
    "names how many search texts are not in the index when the prompt has more than the limit",
    { timeout: 120_000 },
    async () => {
      const shared = { home: realHome(), workingFolder: "/" };
      const loaded = await openNoteSearch(shared, { report: () => {}, download: "allow" });
      if (!loaded.ok) throw new Error(loaded.error);
      const cacheHome = await mkdtemp(join(tmpdir(), "zambil-cache-"));
      await mkdir(join(cacheHome, "zambil"), { recursive: true });
      await symlink(
        join(realHome(), ".cache", "zambil", "models"),
        join(cacheHome, "zambil", "models"),
      );
      const files: Record<string, string> = {};
      for (let i = 0; i < 12; i++) {
        files[`note${i}.md`] =
          `---\ndescription: Note number ${i} about the shop.\nhooks: prompt\n---\nBody.\n`;
      }
      const repo = await writeTestRepo(files);
      const result = await runHook([], {
        stdin: prompt("tell me about the shop"),
        repo,
        cacheHome,
      });
      expect(result.stderr).toBe(
        "zambil hook: 14 descriptions, triggers and names are not in the index, so the similarity match did not score them. Run `zambil index`.\n",
      );
    },
  );
});

describe("zambil hook --harness", () => {
  test("exits with exactly 0 and names the harnesses when the harness is unknown", async () => {
    const repo = await writeTestRepo({ "a.md": "---\nhooks: session-start\n---\nA.\n" });
    const result = await runHook(["--harness", "foo"], { stdin: sessionStart, repo });
    expect({
      code: result.code,
      stdout: result.stdout,
      stderr: result.stderr.split("\n")[0],
    }).toEqual({
      code: 0,
      stdout: "",
      stderr: 'zambil hook: --harness takes claude-code or opencode or pi, not "foo".',
    });
  });

  test("does not warn about a missing subagent hook at a hook that is not the session start", async () => {
    const repo = await writeTestRepo({
      "a.md": "---\ndescription: Shell.\nhooks: [session-start, subagent-start]\n---\nA.\n",
    });
    const claudeConfigFolder = await writeClaudeFolder(["session-start", "prompt"]);
    const subagent = JSON.stringify({
      hook_event_name: "SubagentStart",
      agent_id: "a1",
      agent_type: "Explore",
    });
    const result = await runHook([], { stdin: subagent, repo, claudeConfigFolder });
    expect({ code: result.code, warned: result.stdout.includes("systemMessage") }).toEqual({
      code: 0,
      warned: false,
    });
  });
});
