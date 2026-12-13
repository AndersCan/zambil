import { describe, expect, test } from "vite-plus/test";
import { hintFor, hostInstallHint, readInstallState, reloadInstallState } from "./install-hint.ts";
import type { CliConfig } from "../config.ts";
import { left, right } from "@zambil/core/either";
import { loadRepo } from "@zambil/core/load-repo";
import type { Note } from "@zambil/core/note";
import { writeTestRepo } from "@zambil/core/write-test-repo";

const config: CliConfig = {
  environment: { home: "/home/ada", workingFolder: "/" },
  variables: { CLAUDE_CONFIG_DIR: "/home/ada/claude" },
};
const greet = "---\ndescription: Greet.\nhooks: [session-start]\n---\nHello.\n";
const expectedHint = [
  "The note names session-start, but the zambil hooks in /home/ada/claude/settings.json do not run there yet for this note.",
  "To connect it, the user runs: zambil install",
  "Then the note reaches the agent from the next Claude Code session on.",
].join("\n");

interface NoteNamedOptions {
  hook: string;
}

async function loadedWith(notes: Record<string, string>) {
  const root = await writeTestRepo(notes);
  const loaded = loadRepo(root);
  if (!loaded.ok) throw new Error(loaded.error.message);
  return { root, repo: loaded.value };
}

function noteNamed(notes: readonly Note[], options: NoteNamedOptions): Note {
  const found = notes.find((each) => each.hooks.includes(options.hook));
  if (found === undefined) throw new Error(`no note with ${options.hook}`);
  return found;
}

function settingsWith(commands: Record<string, string[]>) {
  const hooks: Record<string, { hooks: { type: string; command: string }[] }[]> = {};
  for (const [name, list] of Object.entries(commands)) {
    hooks[name] = [{ hooks: list.map((command) => ({ type: "command", command })) }];
  }
  return () => Promise.resolve(right({ hooks }));
}

describe("install hint text", () => {
  test("the hint for an unconnected hook of this repo has the install line", async () => {
    const { root, repo } = await loadedWith({ "greet.md": greet });
    const read = settingsWith({ UserPromptSubmit: [`zambil hook --repo ${root}`] });
    const state = await readInstallState(repo, { config, read });
    const note = noteNamed(repo.notes, { hook: "session-start" });
    expect(hintFor(note, { state, repoFlag: undefined })).toBe(expectedHint);
  });

  test("gives no hint when the settings hold only the zambil hooks of another repo", async () => {
    const { repo } = await loadedWith({ "greet.md": greet });
    const read = settingsWith({ UserPromptSubmit: ["zambil hook --repo /elsewhere"] });
    const state = await readInstallState(repo, { config, read });
    const note = noteNamed(repo.notes, { hook: "session-start" });
    expect(hintFor(note, { state, repoFlag: undefined })).toBeUndefined();
  });

  test("gives the hint when the settings have no zambil hook at all", async () => {
    const { repo } = await loadedWith({ "greet.md": greet });
    const state = await readInstallState(repo, { config, read: settingsWith({}) });
    const note = noteNamed(repo.notes, { hook: "session-start" });
    expect(hintFor(note, { state, repoFlag: undefined })).toBe(expectedHint);
  });

  test("gives no hint for a hook that is already connected", async () => {
    const { root, repo } = await loadedWith({ "greet.md": greet });
    const read = settingsWith({ SessionStart: [`zambil hook --repo ${root}`] });
    const state = await readInstallState(repo, { config, read });
    const note = noteNamed(repo.notes, { hook: "session-start" });
    expect(hintFor(note, { state, repoFlag: undefined })).toBeUndefined();
  });

  test("gives no hint when the settings cannot be read", async () => {
    const { repo } = await loadedWith({ "greet.md": greet });
    function read() {
      return Promise.resolve(left("unreadable"));
    }
    const state = await readInstallState(repo, { config, read });
    const note = noteNamed(repo.notes, { hook: "session-start" });
    expect(hintFor(note, { state, repoFlag: undefined })).toBeUndefined();
  });

  test("a reload that did not load keeps the previous state", async () => {
    const { repo } = await loadedWith({ "greet.md": greet });
    const previous = await readInstallState(repo, { config, read: settingsWith({}) });
    const kept = await reloadInstallState(left("no repo"), { previous, config });
    expect(kept).toBe(previous);
  });

  test("the host's reload returns what it loaded and reads the connection again", async () => {
    const { repo } = await loadedWith({ "greet.md": greet });
    const again = right(repo);
    let connected = false;
    function read() {
      const commands = connected ? { SessionStart: [`zambil hook --repo ${repo.root}`] } : {};
      return settingsWith(commands)();
    }
    const host = await hostInstallHint(repo, {
      config,
      load: () => again,
      repoFlag: undefined,
      read,
    });
    const note = noteNamed(repo.notes, { hook: "session-start" });
    expect(host.hookHint(note)).toBe(expectedHint);
    connected = true;
    expect(host.reload()).toBe(again);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(host.hookHint(note)).toBeUndefined();
  });
});
