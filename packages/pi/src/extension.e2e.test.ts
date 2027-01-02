import { describe, expect, test } from "vite-plus/test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { piExtension } from "./extension.ts";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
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

/** How Pi ends: by itself, or by a signal. */
interface HarnessEnd {
  end: string;
  signal?: NodeJS.Signals;
}

interface PromptOptions {
  cwd?: string;
}

/** The shell line that a hook prints for `context`, in the wire JSON. */
function wire(context: string): string {
  return `echo '${JSON.stringify({ v: 1, context })}'`;
}

/** The event that Pi 0.73.1 sends to `before_agent_start` for a prompt (runner.js emitBeforeAgentStart). */
function beforeAgentStart(prompt: string | undefined): unknown {
  return {
    type: "before_agent_start",
    prompt,
    images: undefined,
    systemPrompt: "You are Pi.",
    systemPromptOptions: {},
  };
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
    return handle(beforeAgentStart("hi"), { context });
  }

  return { dir, settingsPath, writeSettings, answer, handle, prompt };
}

/** Whether a process still runs: `ps` prints no state for one that is gone, and `Z` for one that only waits to be reaped. */
function isRunning(pid: string): boolean {
  const shown = spawnSync("ps", ["-o", "stat=", "-p", pid], { encoding: "utf8" });
  const state = shown.stdout.trim();
  return state !== "" && !state.startsWith("Z");
}

describe("the Pi extension, run by Node", () => {
  /**
   * Pi 0.73.1 (dist/core/extensions/runner.js, emitBeforeAgentStart) builds the event as
   * { type, prompt, images, systemPrompt, systemPromptOptions }: it has no `messageType`.
   */
  test("the extension answers a before_agent_start event in the shape that Pi sends", async () => {
    const dir = mkdtempSync(join(tmpdir(), "zambil-pi-review-1-"));
    mkdirSync(join(dir, "bin"));
    const program = join(dir, "bin", "zambil");
    writeFileSync(program, `#!/bin/sh\ncat >/dev/null\necho '{"v":1,"context":"Note A"}'\n`, {
      mode: 0o755,
    });
    const settingsPath = join(dir, "zambil.json");
    writeFileSync(settingsPath, JSON.stringify({ hooks: { prompt: [`${program} hook`] } }));
    const file = join(dir, "zambil.mjs");
    writeFileSync(file, piExtension({ settingsPath }));

    const handlers: Handler[] = [];
    const loaded = await import(pathToFileURL(file).href);
    loaded.default({
      on: (name: string, handler: Handler) => {
        if (name === "before_agent_start") handlers.push(handler);
      },
    });
    const [handler] = handlers;
    const event = {
      type: "before_agent_start",
      prompt: "hi",
      images: undefined,
      systemPrompt: "You are Pi.",
      systemPromptOptions: {},
    };
    const context = { cwd: dir, sessionManager: { getSessionId: () => "s-1" } };
    expect(await handler?.(event, context)).toEqual(message("Note A"));
  });

  test("parses as JavaScript", () => {
    const dir = mkdtempSync(join(tmpdir(), "zambil-pi-extension-"));
    const file = join(dir, "zambil.mjs");
    writeFileSync(file, piExtension({ settingsPath: "/x/zambil.json" }));
    expect(() => execFileSync(process.execPath, ["--check", file])).not.toThrow();
  });

  test("a hook that answers and leaves a process holding stdout adds its note at once", async () => {
    const loaded = await loadExtension({ "session-start": wire(""), prompt: "" });
    const pidFile = join(loaded.dir, "background.pid");
    const body = `sleep 30 & echo $! > '${pidFile}'\n${wire("Prompt note")}`;
    loaded.answer("prompt", { body });
    const started = Date.now();
    const answered = await loaded.prompt("s-background");
    const elapsed = Date.now() - started;
    process.kill(Number(readFileSync(pidFile, "utf8")), "SIGKILL");
    expect(answered).toEqual(message("Prompt note"));
    expect(elapsed).toBeLessThan(8000);
  }, 20000);

  test("a hook that runs past the timeout is stopped with the processes it started", async () => {
    const loaded = await loadExtension({ "session-start": wire(""), prompt: "" });
    const pidFile = join(loaded.dir, "slow.pid");
    loaded.answer("prompt", { body: `sleep 60 & echo $! > '${pidFile}'; wait` });
    expect(await loaded.prompt("s-slow")).toBeUndefined();
    const pid = readFileSync(pidFile, "utf8").trim();
    expect(isRunning(pid)).toBe(false);
  }, 40000);

  test("a hook whose answer comes from a process that it left behind adds its note", async () => {
    const loaded = await loadExtension({ "session-start": wire(""), prompt: "" });
    loaded.answer("prompt", { body: `(sleep 1; ${wire("Prompt note")}) &` });
    expect(await loaded.prompt("s-late")).toEqual(message("Prompt note"));
  }, 20000);

  test.each<HarnessEnd>([
    { end: "SIGINT", signal: "SIGINT" },
    { end: "SIGTERM", signal: "SIGTERM" },
    { end: "SIGHUP", signal: "SIGHUP" },
    { end: "exit" },
  ])(
    "a hook that still runs is stopped when $end ends Pi",
    async ({ end, signal }) => {
      const loaded = await loadExtension({ "session-start": "", prompt: "" });
      const pidFile = join(loaded.dir, "hook.pid");
      loaded.answer("session-start", { body: `echo $$ > '${pidFile}'; exec sleep 60` });
      const harness = join(loaded.dir, "harness.mjs");
      const event = JSON.stringify(beforeAgentStart("hi"));
      writeFileSync(
        harness,
        `import { existsSync } from "node:fs";
import extension from "./zambil.mjs";
const context = { sessionManager: { getSessionId: () => "s" }, cwd: "/" };
extension({
  on: (name, handler) => {
    if (name === "before_agent_start") handler(${event}, context);
  },
});
if (process.argv[2] === "exit") {
  setInterval(() => existsSync(process.argv[3]) && process.exit(0), 20);
}
`,
      );
      const child = spawn(process.execPath, [harness, end, pidFile], { stdio: "ignore" });
      const ended = once(child, "exit");
      while (!existsSync(pidFile) || readFileSync(pidFile, "utf8") === "") await sleep(20);
      if (signal !== undefined) child.kill(signal);
      await ended;
      expect(child.signalCode ?? "exit").toBe(end);
      const pid = readFileSync(pidFile, "utf8").trim();
      while (isRunning(pid)) await sleep(20);
    },
    8000,
  );

  test("a prompt command with a NUL byte does not drop the session start note", async () => {
    const loaded = await loadExtension({
      "session-start": wire("Start note"),
      prompt: wire("Prompt note"),
    });
    const settings = JSON.parse(readFileSync(loaded.settingsPath, "utf8"));
    settings.hooks.prompt = [`${loaded.dir}/prompt/zambil hook prompt\u0000`];
    writeFileSync(loaded.settingsPath, JSON.stringify(settings));
    expect(await loaded.prompt("run-nul")).toEqual(message("Start note"));
  });

  test("a valid prompt command after a NUL-byte one still gives its note", async () => {
    const loaded = await loadExtension({
      "session-start": wire("Start note"),
      prompt: wire("Prompt note"),
    });
    const settings = JSON.parse(readFileSync(loaded.settingsPath, "utf8"));
    settings.hooks.prompt = [
      `${loaded.dir}/prompt/zambil hook prompt\u0000`,
      `${loaded.dir}/prompt/zambil hook`,
    ];
    writeFileSync(loaded.settingsPath, JSON.stringify(settings));
    expect(await loaded.prompt("run-nul-sibling")).toEqual(message("Start note\n\nPrompt note"));
  });

  test.skipIf(process.platform !== "linux" || spawnSync("which", ["script"]).status !== 0)(
    "a hook keeps the terminal of Pi, so it can open /dev/tty",
    async () => {
      const loaded = await loadExtension({ "session-start": "", prompt: "" });
      loaded.answer("prompt", { body: `: >/dev/tty && ${wire("Prompt note")}` });
      const harness = join(loaded.dir, "terminal.mjs");
      const event = JSON.stringify(beforeAgentStart("hi"));
      const runner = `import extension from "./zambil.mjs";
const context = { sessionManager: { getSessionId: () => "s-tty" }, cwd: "/" };
extension({
  on: (name, handler) => {
    if (name === "before_agent_start") handler(${event}, context).then((out) => console.log("ANSWER " + JSON.stringify(out)));
  },
});
`;
      writeFileSync(harness, runner);
      const command = `${process.execPath} ${harness}`;
      const run = spawnSync("script", ["-qec", command, "/dev/null"], {
        cwd: loaded.dir,
        encoding: "utf8",
        timeout: 20000,
      });
      const answerLine = run.stdout.split(/\r?\n/).find((line) => line.startsWith("ANSWER "));
      expect(
        answerLine === undefined ? undefined : JSON.parse(answerLine.slice("ANSWER ".length)),
      ).toEqual(message("Prompt note"));
    },
    30000,
  );

  test.skipIf(process.platform !== "linux" || spawnSync("which", ["script"]).status !== 0)(
    "a hook that reads /dev/tty gets the typed line",
    async () => {
      const loaded = await loadExtension({ "session-start": "", prompt: "" });
      loaded.answer("prompt", {
        body: `read -r typed </dev/tty; echo '{"v":1,"context":"got:'"$typed"'"}'`,
      });
      const harness = join(loaded.dir, "terminal-read.mjs");
      const event = JSON.stringify(beforeAgentStart("hi"));
      writeFileSync(
        harness,
        `import extension from "./zambil.mjs";
const log = (text) => console.log("LOG " + text);
const tui = { stop: () => log("stop"), start: () => log("start"), requestRender: () => {} };
const ui = { custom: (factory) => factory(tui, {}, {}, () => {}) };
const context = { hasUI: false, ui, sessionManager: { getSessionId: () => "s" }, cwd: "/" };
extension({
  on: (name, handler) => {
    if (name === "before_agent_start") handler(${event}, context).then((out) => log("answer " + JSON.stringify(out)));
  },
});
`,
      );
      const run = spawnSync("script", ["-qec", `${process.execPath} ${harness}`, "/dev/null"], {
        cwd: loaded.dir,
        encoding: "utf8",
        input: "typed-line\n",
        timeout: 20000,
      });
      const logged = run.stdout.split(/\r?\n/).filter((line) => line.startsWith("LOG "));
      const answer = JSON.stringify(message("got:typed-line"));
      expect(logged).toEqual([`LOG answer ${answer}`]);
    },
    30000,
  );

  test.skipIf(process.platform !== "linux" || spawnSync("which", ["script"]).status !== 0)(
    "a hook that reads /dev/tty gets the typed line when ps is not on PATH",
    async () => {
      const loaded = await loadExtension({ "session-start": "", prompt: "" });
      loaded.answer("prompt", {
        body: `read -r typed </dev/tty; echo '{"v":1,"context":"got:'"$typed"'"}'`,
      });
      // A PATH with every command of /usr/bin and /usr/local/bin except ps.
      const bin = join(loaded.dir, "bin");
      mkdirSync(bin);
      const linked = new Set<string>();
      for (const dir of ["/usr/bin", "/usr/local/bin"]) {
        if (!existsSync(dir)) continue;
        for (const name of readdirSync(dir)) {
          if (name === "ps" || linked.has(name)) continue;
          linked.add(name);
          symlinkSync(join(dir, name), join(bin, name));
        }
      }
      const harness = join(loaded.dir, "terminal-no-ps.mjs");
      const event = JSON.stringify(beforeAgentStart("hi"));
      writeFileSync(
        harness,
        `import extension from "./zambil.mjs";
const log = (text) => console.log("LOG " + text);
const tui = { stop: () => log("stop"), start: () => log("start"), requestRender: () => {} };
const ui = { custom: (factory) => factory(tui, {}, {}, () => {}) };
const context = { hasUI: false, ui, sessionManager: { getSessionId: () => "s-no-ps" }, cwd: "/" };
extension({
  on: (name, handler) => {
    if (name === "before_agent_start") handler(${event}, context).then((out) => log("answer " + JSON.stringify(out)));
  },
});
`,
      );
      const run = spawnSync("script", ["-qec", `${process.execPath} ${harness}`, "/dev/null"], {
        cwd: loaded.dir,
        encoding: "utf8",
        input: "typed-line\n",
        env: { ...process.env, PATH: bin },
        timeout: 20000,
      });
      const logged = run.stdout.split(/\r?\n/).filter((line) => line.startsWith("LOG "));
      const answer = JSON.stringify(message("got:typed-line"));
      expect(logged).toEqual([`LOG answer ${answer}`]);
    },
    30000,
  );

  test.skipIf(process.platform !== "linux" || spawnSync("which", ["script"]).status !== 0)(
    "the screen of Pi stops while a hook reads the terminal, then starts again",
    async () => {
      const loaded = await loadExtension({ "session-start": "", prompt: "" });
      loaded.answer("prompt", {
        body: `read -r typed </dev/tty; echo '{"v":1,"context":"got:'"$typed"'"}'`,
      });
      const harness = join(loaded.dir, "terminal-read.mjs");
      const event = JSON.stringify(beforeAgentStart("hi"));
      writeFileSync(
        harness,
        `import extension from "./zambil.mjs";
const log = (text) => console.log("LOG " + text);
const tui = { stop: () => log("stop"), start: () => log("start"), requestRender: () => {} };
const ui = { custom: (factory) => factory(tui, {}, {}, () => {}) };
const context = { hasUI: true, ui, sessionManager: { getSessionId: () => "s" }, cwd: "/" };
extension({
  on: (name, handler) => {
    if (name === "before_agent_start") handler(${event}, context).then((out) => log("answer " + JSON.stringify(out)));
  },
});
`,
      );
      const run = spawnSync("script", ["-qec", `${process.execPath} ${harness}`, "/dev/null"], {
        cwd: loaded.dir,
        encoding: "utf8",
        input: "typed-line\n",
        timeout: 20000,
      });
      const logged = run.stdout.split(/\r?\n/).filter((line) => line.startsWith("LOG "));
      const answer = JSON.stringify(message("got:typed-line"));
      expect(logged).toEqual(["LOG stop", "LOG start", `LOG answer ${answer}`]);
    },
    30000,
  );

  test.skipIf(process.platform !== "linux" || spawnSync("which", ["script"]).status !== 0)(
    "a hook that reads /dev/tty and gets no line is stopped at the time limit, and the screen of Pi comes back",
    async () => {
      const loaded = await loadExtension({ "session-start": "", prompt: "" });
      loaded.answer("prompt", {
        body: "read -r typed </dev/tty; exec sleep 30",
      });
      const harness = join(loaded.dir, "terminal-read.mjs");
      const event = JSON.stringify(beforeAgentStart("hi"));
      writeFileSync(
        harness,
        `import extension from "./zambil.mjs";
const log = (text) => console.log("LOG " + text);
const tui = { stop: () => log("stop"), start: () => log("start"), requestRender: () => {} };
const ui = { custom: (factory) => factory(tui, {}, {}, () => {}) };
const context = { hasUI: true, ui, sessionManager: { getSessionId: () => "s" }, cwd: "/" };
extension({
  on: (name, handler) => {
    if (name === "before_agent_start") handler(${event}, context).then((out) => log("answer " + JSON.stringify(out)));
  },
});
`,
      );
      const run = spawnSync("script", ["-qec", `${process.execPath} ${harness}`, "/dev/null"], {
        cwd: loaded.dir,
        encoding: "utf8",
        input: "",
        timeout: 25000,
      });
      const logged = run.stdout.split(/\r?\n/).filter((line) => line.startsWith("LOG "));
      expect(logged).toEqual(["LOG stop", "LOG start", "LOG answer undefined"]);
    },
    30000,
  );

  test.skipIf(process.platform !== "linux" || spawnSync("which", ["script"]).status !== 0)(
    "a hook that reads the terminal is stopped when stdin is not a terminal, and gets no screen change",
    async () => {
      const loaded = await loadExtension({ "session-start": "", prompt: "" });
      loaded.answer("prompt", {
        body: `read -r typed </dev/tty; echo '{"v":1,"context":"got:'"$typed"'"}'`,
      });
      const harness = join(loaded.dir, "terminal-read.mjs");
      const event = JSON.stringify(beforeAgentStart("hi"));
      writeFileSync(
        harness,
        `import extension from "./zambil.mjs";
const log = (text) => console.log("LOG " + text);
const tui = { stop: () => log("stop"), start: () => log("start"), requestRender: () => {} };
const ui = { custom: (factory) => factory(tui, {}, {}, () => {}) };
const context = { hasUI: true, ui, sessionManager: { getSessionId: () => "s" }, cwd: "/" };
extension({
  on: (name, handler) => {
    if (name === "before_agent_start") handler(${event}, context).then((out) => log("answer " + JSON.stringify(out)));
  },
});
`,
      );
      // The pty is the controlling terminal, but stdin is /dev/null, so the lender is not offered.
      const run = spawnSync(
        "script",
        ["-qec", `${process.execPath} ${harness} < /dev/null`, "/dev/null"],
        {
          cwd: loaded.dir,
          encoding: "utf8",
          input: "typed-line\n",
          timeout: 20000,
        },
      );
      const logged = run.stdout.split(/\r?\n/).filter((line) => line.startsWith("LOG "));
      expect(logged).toEqual(["LOG answer undefined"]);
    },
    30000,
  );

  test.skipIf(process.platform !== "linux" || spawnSync("which", ["script"]).status !== 0)(
    "a hook that reads the terminal past the time limit, while Pi is still lending the screen, restarts the screen once",
    async () => {
      const loaded = await loadExtension({ "session-start": "", prompt: "" });
      loaded.answer("prompt", {
        body: "read -r typed </dev/tty; exec sleep 30",
      });
      const harness = join(loaded.dir, "terminal-read.mjs");
      const event = JSON.stringify(beforeAgentStart("hi"));
      writeFileSync(
        harness,
        `import extension from "./zambil.mjs";
const log = (text) => console.log("LOG " + text);
const tui = { stop: () => log("stop"), start: () => log("start"), requestRender: () => {} };
// The screen is handed over only after the time limit has passed, so the hook finishes first.
const ui = { custom: (factory) => setTimeout(() => factory(tui, {}, {}, () => {}), 10500) };
const context = { hasUI: true, ui, sessionManager: { getSessionId: () => "s" }, cwd: "/" };
extension({
  on: (name, handler) => {
    if (name === "before_agent_start") handler(${event}, context).then((out) => log("answer " + JSON.stringify(out)));
  },
});
`,
      );
      const run = spawnSync("script", ["-qec", `${process.execPath} ${harness}`, "/dev/null"], {
        cwd: loaded.dir,
        encoding: "utf8",
        input: "",
        timeout: 25000,
      });
      const logged = run.stdout.split(/\r?\n/).filter((line) => line.startsWith("LOG "));
      expect(logged).toEqual(["LOG answer undefined", "LOG stop", "LOG start"]);
    },
    30000,
  );

  test.skipIf(process.platform !== "linux" || spawnSync("which", ["script"]).status !== 0)(
    "the screen of Pi comes back only after a stopped hook has exited",
    async () => {
      const loaded = await loadExtension({ "session-start": "", prompt: "" });
      const pidFile = join(loaded.dir, "hook.pid");
      loaded.answer("prompt", {
        body: `echo $$ > ${pidFile}; read -r typed </dev/tty; exec sleep 30`,
      });
      const harness = join(loaded.dir, "terminal-read.mjs");
      const event = JSON.stringify(beforeAgentStart("hi"));
      writeFileSync(
        harness,
        `import { readFileSync } from "node:fs";
import extension from "./zambil.mjs";
const log = (text) => console.log("LOG " + text);
const alive = () => {
  try {
    process.kill(Number(readFileSync(${JSON.stringify(pidFile)}, "utf8")), 0);
    return "alive";
  } catch {
    return "dead";
  }
};
const tui = { stop: () => log("stop"), start: () => log("start " + alive()), requestRender: () => {} };
const ui = { custom: (factory) => factory(tui, {}, {}, () => {}) };
const context = { hasUI: true, ui, sessionManager: { getSessionId: () => "s" }, cwd: "/" };
extension({
  on: (name, handler) => {
    if (name === "before_agent_start") handler(${event}, context).then((out) => log("answer " + JSON.stringify(out)));
  },
});
`,
      );
      const run = spawnSync("script", ["-qec", `${process.execPath} ${harness}`, "/dev/null"], {
        cwd: loaded.dir,
        encoding: "utf8",
        input: "",
        timeout: 25000,
      });
      const logged = run.stdout.split(/\r?\n/).filter((line) => line.startsWith("LOG "));
      expect(logged).toEqual(["LOG stop", "LOG start dead", "LOG answer undefined"]);
    },
    30000,
  );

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

  test("answers nothing when the event has no prompt string", async () => {
    const loaded = await loadExtension({
      "session-start": wire("Start note"),
      prompt: wire("Prompt note"),
    });
    expect(
      await loaded.handle(beforeAgentStart(undefined), {
        context: { sessionManager: { getSessionId: () => "run-9" }, cwd: loaded.dir },
      }),
    ).toBeUndefined();
  });

  test("reads a settings file that starts with a byte order mark", async () => {
    const loaded = await loadExtension({ "session-start": wire(""), prompt: wire("Prompt note") });
    writeFileSync(loaded.settingsPath, `\uFEFF${readFileSync(loaded.settingsPath, "utf8")}`);
    expect(await loaded.prompt("s-mark")).toEqual(message("Prompt note"));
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
    expect(await loaded.handle(beforeAgentStart("hi"), { context: {} })).toBeUndefined();
  });

  test("stops a hook that does not answer in time and sends the prompt notes", async () => {
    const loaded = await loadExtension({
      "session-start": "exec sleep 30",
      prompt: wire("Prompt note"),
    });
    expect(await loaded.prompt("run-8")).toEqual(message("Prompt note"));
  }, 20000);
});
