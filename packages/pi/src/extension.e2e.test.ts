import { describe, expect, test } from "vite-plus/test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { piExtension } from "./extension.ts";
import { tmpdir } from "node:os";

type Handler = (event: unknown, ctx: unknown) => Promise<unknown>;

interface Answers {
  "session-start": string;
  prompt: string;
}

interface AnswerOptions {
  body: string;
}

interface HandleOptions {
  context: unknown;
}

interface PromptOptions {
  cwd?: string;
}

/** The shell line that a hook prints for `context`, in the wire JSON. */
function wire(context: string): string {
  return `echo '${JSON.stringify({ v: 1, context })}'`;
}

/** The hidden message that the extension returns for `content`. */
function message(content: string): unknown {
  return { message: { customType: "zambil", content, display: false } };
}

/**
 * Runs the generated extension in Node with a fake Pi. Each hook is a `zambil hook` program that runs
 * the shell in its `answer` file, so a test can change what a hook prints.
 */
async function loadExtension(answers: Answers) {
  const dir = mkdtempSync(join(tmpdir(), "zambil-pi-run-"));
  const hooks: Record<string, string[]> = {};
  for (const name of ["session-start", "prompt"]) {
    mkdirSync(join(dir, name));
    const program = join(dir, name, "zambil");
    writeFileSync(program, `#!/bin/sh\ncat >/dev/null\nsh "${join(dir, name, "answer")}"\n`, {
      mode: 0o755,
    });
    hooks[name] = [`${program} hook`];
  }
  const settingsPath = join(dir, "zambil.json");

  function writeSettings(names: string[]): void {
    const chosen = Object.fromEntries(names.map((name) => [name, hooks[name]]));
    writeFileSync(settingsPath, JSON.stringify({ hooks: chosen }));
  }

  function answer(name: string, options: AnswerOptions): void {
    writeFileSync(join(dir, name, "answer"), `${options.body}\n`);
  }

  writeSettings(["session-start", "prompt"]);
  answer("session-start", { body: answers["session-start"] });
  answer("prompt", { body: answers.prompt });
  const file = join(dir, "zambil.mjs");
  writeFileSync(file, piExtension({ settingsPath }));

  const handlers: Handler[] = [];
  const extension = await import(pathToFileURL(file).href);
  extension.default({
    on: (name: string, handler: Handler) => {
      if (name === "before_agent_start") handlers.push(handler);
    },
  });

  function handle(event: unknown, options: HandleOptions): Promise<unknown> {
    const [handler] = handlers;
    if (handler === undefined) throw new Error("the extension registered no before_agent_start");
    return handler(event, options.context);
  }

  function prompt(sessionId: string, options: PromptOptions = {}): Promise<unknown> {
    const context = { sessionManager: { getSessionId: () => sessionId }, cwd: options.cwd ?? dir };
    return handle({ messageType: "user", prompt: "hi" }, { context });
  }

  return { dir, settingsPath, writeSettings, answer, handle, prompt };
}

describe("the Pi extension, run by Node", () => {
  test("parses as JavaScript", () => {
    const dir = mkdtempSync(join(tmpdir(), "zambil-pi-extension-"));
    const file = join(dir, "zambil.mjs");
    writeFileSync(file, piExtension({ settingsPath: "/x/zambil.json" }));
    expect(() => execFileSync(process.execPath, ["--check", file])).not.toThrow();
  });

  test("shows the session start notes before the prompt notes, as one hidden message", async () => {
    const loaded = await loadExtension({
      "session-start": wire("Start note"),
      prompt: wire("Prompt note"),
    });
    expect(await loaded.prompt("run-1")).toEqual(message("Start note\n\nPrompt note"));
  });

  test("sends the session start notes once per session", async () => {
    const loaded = await loadExtension({
      "session-start": wire("Start note"),
      prompt: wire("Prompt note"),
    });
    await loaded.prompt("run-2");
    expect(await loaded.prompt("run-2")).toEqual(message("Prompt note"));
  });

  test("runs the session start again after its hook fails to answer", async () => {
    const loaded = await loadExtension({ "session-start": "exit 3", prompt: wire("Prompt note") });
    expect(await loaded.prompt("run-3")).toEqual(message("Prompt note"));
    loaded.answer("session-start", { body: wire("Start note") });
    expect(await loaded.prompt("run-3")).toEqual(message("Start note\n\nPrompt note"));
  });

  test("forgets the oldest started session once 1000 are remembered", async () => {
    const loaded = await loadExtension({
      "session-start": wire("Start note"),
      prompt: wire("Prompt note"),
    });
    loaded.writeSettings([]);
    await loaded.prompt("oldest");
    // The calls must run in order: the oldest session is the first one that was started.
    await Promise.all(Array.from({ length: 1000 }, (_, index) => loaded.prompt(`later-${index}`)));
    loaded.writeSettings(["session-start"]);
    expect(await loaded.prompt("oldest")).toEqual(message("Start note"));
  });

  test("answers nothing when the hooks print text that is not the wire JSON", async () => {
    const loaded = await loadExtension({
      "session-start": "echo 'not json'",
      prompt: `echo '{"v":2,"context":"x"}'`,
    });
    expect(await loaded.prompt("run-4")).toBeUndefined();
  });

  test("answers nothing for a message that is not the user's", async () => {
    const loaded = await loadExtension({
      "session-start": wire("Start note"),
      prompt: wire("Prompt note"),
    });
    expect(
      await loaded.handle({ messageType: "assistant", prompt: "hi" }, { context: {} }),
    ).toBeUndefined();
  });

  test("answers nothing when the settings file is missing", async () => {
    const loaded = await loadExtension({
      "session-start": wire("Start note"),
      prompt: wire("Prompt note"),
    });
    rmSync(loaded.settingsPath);
    expect(await loaded.prompt("run-5")).toBeUndefined();
  });

  test("answers nothing when the hook program cannot start", async () => {
    const loaded = await loadExtension({
      "session-start": wire("Start note"),
      prompt: wire("Prompt note"),
    });
    expect(
      await loaded.prompt("run-6", { cwd: join(loaded.dir, "no-such-folder") }),
    ).toBeUndefined();
  });

  test("answers nothing when the prompt hook fails, so the prompt goes on unchanged", async () => {
    const loaded = await loadExtension({ "session-start": "exit 0", prompt: "exit 3" });
    expect(await loaded.prompt("run-7")).toBeUndefined();
  });

  test("leaves the prompt unchanged when the event has no session", async () => {
    const loaded = await loadExtension({
      "session-start": wire("Start note"),
      prompt: wire("Prompt note"),
    });
    expect(
      await loaded.handle({ messageType: "user", prompt: "hi" }, { context: {} }),
    ).toBeUndefined();
  });

  test("stops a hook that does not answer in time and sends the prompt notes", async () => {
    const loaded = await loadExtension({
      "session-start": "exec sleep 30",
      prompt: wire("Prompt note"),
    });
    expect(await loaded.prompt("run-8")).toEqual(message("Prompt note"));
  }, 20000);
});
