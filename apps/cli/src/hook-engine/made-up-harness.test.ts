import { describe, expect, test } from "vite-plus/test";
import {
  type Harness,
  type HookInput,
  hookNames,
  type WriteOutputOptions,
} from "@zambil/core/harness";
import { answerHook } from "./answer-hook.ts";
import { checkHookNames } from "../check/check-hook-names.ts";
import { hooksToInstall } from "./hooks-to-install.ts";
import { loadRepo } from "@zambil/core/load-repo";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";
import { right } from "@zambil/core/either";
const now = new Date(2026, 10, 27, 9, 0);

/** A made-up hook call: the event name, and the prompt text when it is a prompt. */
interface MadeUpCall {
  event: string;
  text: string;
}

function isMadeUpCall(value: unknown): value is MadeUpCall {
  if (typeof value !== "object" || value === null) return false;
  return (
    "event" in value &&
    typeof value.event === "string" &&
    "text" in value &&
    typeof value.text === "string"
  );
}

/** The zambil input of a made-up call. A made-up event that zambil does not map gives no input. */
function inputOf(call: MadeUpCall): HookInput | undefined {
  switch (call.event) {
    case "onOpen":
      return { kind: "plain", hook: "session-start" };
    case "onAsk":
      return { kind: "prompt", hook: "prompt", prompt: call.text };
    default:
      return undefined;
  }
}

function readMadeUp(raw: string) {
  const parsed: unknown = JSON.parse(raw);
  if (!isMadeUpCall(parsed)) return right(undefined);
  const input = inputOf(parsed);
  return right(input === undefined ? undefined : { input });
}

interface ConnectOptions {
  hooks: readonly string[];
  command: string;
}

function disconnectMadeUp(settings: Record<string, unknown>) {
  const { madeUp: _removed, ...rest } = settings;
  return right(rest);
}

function writeMadeUp(options: WriteOutputOptions): string {
  return JSON.stringify({ at: options.input.hook, injected: options.result.context });
}

/** A harness with made-up events. It connects zambil's `session-start` and `prompt`, and no other hook. */
const madeUp: Harness = {
  id: "made-up",
  name: "Made Up",
  settingsPath: () => "/made-up/settings.json",
  ownsSettingsFile: false,
  files: () => [],
  oldFiles: () => [],
  showsMessage: true,
  startsAtFirstPrompt: false,
  hooks: ["session-start", "prompt"],
  readInput: readMadeUp,
  writeOutput: writeMadeUp,
  zambilNameOf: (hookEvent) => {
    switch (hookEvent) {
      case "onOpen":
        return "session-start";
      case "onAsk":
        return "prompt";
      default:
        return undefined;
    }
  },
  connect: (settings: Record<string, unknown>, options: ConnectOptions) =>
    right({ ...settings, madeUp: { hooks: options.hooks, command: options.command } }),
  disconnect: disconnectMadeUp,
  report: (settings) => {
    const found = settings.madeUp;
    const hooks =
      typeof found === "object" && found !== null && "hooks" in found ? found.hooks : [];
    return right(
      Array.isArray(hooks) && hooks[0] === "session-start" ? { "session-start": ["zb hook"] } : {},
    );
  },
};

/** The zambil offer for the note `rebase`, as the prompt hook writes it in this repo. */
function offerOf(root: string): string {
  return `<zambil-offer name="rebase" kind="note" reason="match" load="zambil load rebase --repo ${root}">How to rebase.</zambil-offer>`;
}

const notes = {
  "welcome.md": "---\ndescription: Welcome.\nhooks: session-start\n---\nHello there.\n",
  "rebase.md": "---\ndescription: How to rebase.\n---\nRun git rebase.\n",
  "a.md": "---\ndescription: Names hooks.\nhooks: [onOpen, subagent-start, nope]\n---\nBody.\n",
};

describe("a harness with made-up events", () => {
  test("connects its hooks, reports them, and disconnects them", () => {
    const connected = madeUp.connect(
      { keep: true },
      { hooks: ["session-start", "prompt"], command: "zb hook" },
    );
    expect(connected).toEqual(
      right({ keep: true, madeUp: { hooks: ["session-start", "prompt"], command: "zb hook" } }),
    );
    if (!connected.ok) throw new Error("connect failed");
    expect(madeUp.report(connected.value)).toEqual(right({ "session-start": ["zb hook"] }));
    expect(madeUp.disconnect(connected.value)).toEqual(right({ keep: true }));
  });

  test("injects the note of the hook it reads, and offers a similar note at its prompt", () => {
    const root = "/repo";
    const repo = loadRepo(root, { files: memoryRepoFiles(root, notes) });
    if (!repo.ok) throw new Error("no repo");
    const opened = readMadeUp(JSON.stringify({ event: "onOpen", text: "" }));
    if (!opened.ok || opened.value === undefined) throw new Error("no input");
    const openedAnswer = answerHook(repo.value, { input: opened.value.input, now });
    const openedText = madeUp.writeOutput({
      result: openedAnswer.result,
      input: opened.value.input,
    });
    expect(JSON.parse(openedText)).toEqual({
      at: "session-start",
      injected: expect.stringContaining("Hello there."),
    });

    const asked = readMadeUp(JSON.stringify({ event: "onAsk", text: "how do I rebase" }));
    if (!asked.ok || asked.value === undefined) throw new Error("no input");
    const similarNotes = repo.value.notes.filter((note) => note.name === "rebase");
    const answer = answerHook(repo.value, { input: asked.value.input, now, similarNotes });
    const text = madeUp.writeOutput({ result: answer.result, input: asked.value.input });
    expect(JSON.parse(text)).toEqual({ at: "prompt", injected: offerOf(root) });
  });

  test("an event that the harness does not map gives no request", () => {
    expect(readMadeUp(JSON.stringify({ event: "onStop", text: "" }))).toEqual(right(undefined));
  });

  test("names a made-up event, a hook the harness leaves out, and an unknown name", () => {
    const known = hookNames.join(", ");
    const repo = loadRepo("/repo", { files: memoryRepoFiles("/repo", notes) });
    if (!repo.ok) throw new Error("no repo");
    expect(checkHookNames(repo.value.notes, madeUp)).toEqual([
      {
        severity: "error",
        path: "a.md",
        message: '`hooks` names "onOpen", the Made Up name. Write "session-start"',
      },
      {
        severity: "warning",
        path: "a.md",
        message:
          '`hooks` names "subagent-start", but Made Up does not connect that hook, so the note does not reach the agent there',
      },
      {
        severity: "error",
        path: "a.md",
        message: `\`hooks\` names "nope", but zambil has no such hook. Its hooks are ${known}`,
      },
    ]);
  });

  test("install connects the zambil hooks that the notes name and the harness supports", () => {
    const repo = loadRepo("/repo", { files: memoryRepoFiles("/repo", notes) });
    if (!repo.ok) throw new Error("no repo");
    expect(hooksToInstall(repo.value.notes, madeUp)).toEqual(["session-start", "prompt"]);
  });
});
