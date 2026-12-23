import { describe, expect, test } from "vite-plus/test";
import { opencodePlugin } from "./plugin.ts";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { tmpdir } from "node:os";

const plugin = opencodePlugin({ settingsPath: "/x/zambil.json" });

describe("the OpenCode plugin as a file", () => {
  test("parses as JavaScript", () => {
    const dir = mkdtempSync(join(tmpdir(), "zambil-opencode-plugin-"));
    const file = join(dir, "zambil.mjs");
    writeFileSync(file, plugin);
    expect(() => execFileSync(process.execPath, ["--check", file])).not.toThrow();
  });
});

interface StartOptions {
  /** The hook commands in zambil.json, or "broken" for a settings file that is not JSON. */
  hooks: Record<string, string[]> | "broken";
  /** What the settings file starts with, before its JSON. */
  settingsStart?: string;
  /** The parent session of each session id; a session not listed has no parent. */
  parents?: Record<string, string>;
  /** Makes the session lookup throw. */
  lookupFails?: boolean;
  /** Receives the id of each session that the plugin looks up. */
  lookups?: string[];
}

interface UserMessage {
  input: { sessionID: string };
  output: { message: { id: string }; parts: { type: string; text: string; synthetic?: boolean }[] };
}

type Hooks = Awaited<ReturnType<typeof startPlugin>>;

interface SendOptions {
  hooks: Hooks;
  message: UserMessage;
}

interface ClientOptions {
  parents: Record<string, string>;
  lookupFails: boolean;
  lookups: string[];
}

interface HookCommandOptions {
  context: string;
  file: string;
}

/** Writes the plugin and its settings in a temp folder, and loads it the way OpenCode does. */
async function startPlugin(options: StartOptions) {
  const dir = mkdtempSync(join(tmpdir(), "zambil-opencode-run-"));
  const settingsPath = join(dir, "zambil.json");
  const settings =
    options.hooks === "broken" ? "{ not json" : JSON.stringify({ hooks: options.hooks });
  writeFileSync(settingsPath, (options.settingsStart ?? "") + settings);
  const file = join(dir, "zambil.mjs");
  writeFileSync(file, opencodePlugin({ settingsPath }));
  const { ZambilPlugin } = await import(pathToFileURL(file).href);
  const client = fakeClient({
    parents: options.parents ?? {},
    lookupFails: options.lookupFails ?? false,
    lookups: options.lookups ?? [],
  });
  return ZambilPlugin({ client, directory: tmpdir() });
}

interface SessionRequest {
  path: { id: string };
}

/** A client whose `session.get` answers with each session's parent. */
function fakeClient(options: ClientOptions) {
  return {
    session: {
      get: (request: SessionRequest) => {
        options.lookups.push(request.path.id);
        if (options.lookupFails) return Promise.reject(new Error("no session"));
        return Promise.resolve({ data: { parentID: options.parents[request.path.id] } });
      },
    },
  };
}

interface MessageOptions {
  sessionID: string;
  text: string;
}

function userMessage(options: MessageOptions): UserMessage {
  return {
    input: { sessionID: options.sessionID },
    output: {
      message: { id: "msg_" + options.text },
      parts: [{ type: "text", text: options.text }],
    },
  };
}

function onPath(name: string): boolean {
  try {
    execFileSync("/bin/sh", ["-c", `command -v ${name}`], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

/**
 * A hook command in zambil's form: it runs `zambil hook` (a program that is not installed, so it fails
 * quietly), then saves its request to `file` and prints zambil's wire JSON with `context`.
 */
const zambilRun = "/nonexistent/zambil hook 2>/dev/null; ";

function hookCommand(options: HookCommandOptions): string {
  const wire = JSON.stringify({ v: 1, context: options.context });
  return `${zambilRun}cat > '${options.file}'; printf '%s' '${wire}'`;
}

function tempFile(name: string): string {
  return join(mkdtempSync(join(tmpdir(), "zambil-req-")), name);
}

function notes(sent: UserMessage): string[] {
  const texts: string[] = [];
  for (const part of sent.output.parts) if (part.synthetic) texts.push(part.text);
  return texts;
}

async function send(options: SendOptions): Promise<void> {
  await options.hooks["chat.message"](options.message.input, options.message.output);
}

describe("the OpenCode plugin at run time", () => {
  test("a first message gets the session-start and prompt notes, and a later one only the prompt note", async () => {
    const hooks = await startPlugin({
      hooks: {
        "session-start": [hookCommand({ context: "Welcome", file: tempFile("start.json") })],
        prompt: [hookCommand({ context: "Counter note", file: tempFile("prompt.json") })],
      },
    });
    const first = userMessage({ sessionID: "s1", text: "z:counter please" });
    await send({ hooks, message: first });
    expect(notes(first)).toEqual(["Welcome", "Counter note"]);
    const second = userMessage({ sessionID: "s1", text: "again" });
    await send({ hooks, message: second });
    expect(notes(second)).toEqual(["Counter note"]);
  });

  test("a user's own prompt hook before zambil's does not hide the prompt note", async () => {
    const hooks = await startPlugin({
      hooks: {
        prompt: [
          "echo user-own-hook >/dev/null",
          hookCommand({ context: "NOTES", file: tempFile("prompt.json") }),
        ],
      },
    });
    const message = userMessage({ sessionID: "s5", text: "hello" });
    await send({ hooks, message });
    expect(notes(message)).toEqual(["NOTES"]);
  });

  test("the prompt request carries the session, the user's text and the folder", async () => {
    const saved = tempFile("prompt.json");
    const hooks = await startPlugin({
      hooks: { prompt: [hookCommand({ context: "Note", file: saved })] },
    });
    await send({ hooks, message: userMessage({ sessionID: "s9", text: "hello there" }) });
    expect(JSON.parse(readFileSync(saved, "utf8"))).toEqual({
      v: 1,
      hook: "prompt",
      sessionId: "s9",
      prompt: "hello there",
      cwd: tmpdir(),
    });
  });

  test("a subagent gets the subagent-start note for its parent, and no prompt note", async () => {
    const saved = tempFile("start.json");
    const hooks = await startPlugin({
      hooks: {
        "subagent-start": [hookCommand({ context: "Helper note", file: saved })],
        prompt: [hookCommand({ context: "Counter note", file: tempFile("prompt.json") })],
      },
      parents: { child: "parent" },
    });
    const sub = userMessage({ sessionID: "child", text: "task work" });
    await send({ hooks, message: sub });
    expect(notes(sub)).toEqual(["Helper note"]);
    expect(JSON.parse(readFileSync(saved, "utf8"))).toMatchObject({
      hook: "subagent-start",
      sessionId: "parent",
      agentId: "child",
    });
  });

  test("a failed session-start is run again on the next message", async () => {
    const flag = tempFile("ready");
    const hooks = await startPlugin({
      hooks: {
        "session-start": [
          `${zambilRun}test -f '${flag}' && printf '%s' '{"v":1,"context":"Welcome"}' || exit 1`,
        ],
      },
    });
    const first = userMessage({ sessionID: "s2", text: "one" });
    await send({ hooks, message: first });
    expect(notes(first)).toEqual([]);
    writeFileSync(flag, "");
    const second = userMessage({ sessionID: "s2", text: "two" });
    await send({ hooks, message: second });
    expect(notes(second)).toEqual(["Welcome"]);
  });

  test("a repeated call for the same message adds the notes once", async () => {
    const hooks = await startPlugin({
      hooks: { prompt: [hookCommand({ context: "Once", file: tempFile("p.json") })] },
    });
    const once = userMessage({ sessionID: "s3", text: "hi" });
    await send({ hooks, message: once });
    await send({ hooks, message: once });
    expect(notes(once)).toEqual(["Once"]);
  });

  test("output that is not zambil's wire JSON adds no note", async () => {
    const hooks = await startPlugin({ hooks: { prompt: ["echo not-json"] } });
    const plain = userMessage({ sessionID: "s4", text: "hi" });
    await send({ hooks, message: plain });
    expect(notes(plain)).toEqual([]);
  });

  test("a hook that exits non-zero adds no note", async () => {
    const hooks = await startPlugin({ hooks: { prompt: ["exit 3"] } });
    const plain = userMessage({ sessionID: "s6", text: "hi" });
    await send({ hooks, message: plain });
    expect(notes(plain)).toEqual([]);
  });

  test("a settings file that starts with a byte order mark still runs its hooks", async () => {
    const command = hookCommand({ context: "Note A", file: tempFile("request.json") });
    const hooks = await startPlugin({ hooks: { prompt: [command] }, settingsStart: "\uFEFF" });
    const sent = userMessage({ sessionID: "s12", text: "hi" });
    await send({ hooks, message: sent });
    expect(notes(sent)).toEqual(["Note A"]);
  });

  test("a settings file that is not JSON leaves the message unchanged", async () => {
    const hooks = await startPlugin({ hooks: "broken" });
    const plain = userMessage({ sessionID: "s5", text: "hi" });
    await send({ hooks, message: plain });
    expect(plain.output.parts).toHaveLength(1);
  });

  test("a session lookup that throws leaves the message unchanged and does not throw", async () => {
    const hooks = await startPlugin({ hooks: { prompt: ["echo"] }, lookupFails: true });
    const plain = userMessage({ sessionID: "s7", text: "hi" });
    await expect(send({ hooks, message: plain })).resolves.toBeUndefined();
    expect(plain.output.parts).toHaveLength(1);
  });

  test("a hook that runs past the timeout is stopped and adds no note", async () => {
    const hooks = await startPlugin({ hooks: { prompt: ["exec sleep 30"] } });
    const slow = userMessage({ sessionID: "s8", text: "hi" });
    await send({ hooks, message: slow });
    expect(notes(slow)).toEqual([]);
  }, 20000);

  test("a hook whose child outlives the shell is stopped, and the message is answered at the timeout", async () => {
    const hooks = await startPlugin({ hooks: { prompt: ["sleep 30 & wait"] } });
    const slow = userMessage({ sessionID: "s9", text: "hi" });
    const started = Date.now();
    await send({ hooks, message: slow });
    expect(Date.now() - started).toBeLessThan(15000);
    expect(notes(slow)).toEqual([]);
  }, 40000);

  test.skipIf(!onPath("setsid"))(
    "a hook whose grandchild leaves the process group and holds stdout is answered at the timeout",
    async () => {
      const pidFile = tempFile("setsid.pid");
      const hooks = await startPlugin({
        hooks: { prompt: [zambilRun + `setsid sleep 30 & echo $! > '${pidFile}'; wait`] },
      });
      const slow = userMessage({ sessionID: "s10", text: "hi" });
      const started = Date.now();
      await send({ hooks, message: slow });
      const elapsed = Date.now() - started;
      // The sleep left the killed group, so stop it here.
      process.kill(Number(readFileSync(pidFile, "utf8")), "SIGKILL");
      expect(elapsed).toBeLessThan(15000);
      expect(notes(slow)).toEqual([]);
    },
    40000,
  );

  test("a hook that answers and leaves a process holding stdout adds its note at once", async () => {
    const pidFile = tempFile("background.pid");
    const wire = JSON.stringify({ v: 1, context: "Note A" });
    const command = `${zambilRun}sleep 30 & echo $! > '${pidFile}'; echo '${wire}'`;
    const hooks = await startPlugin({ hooks: { prompt: [command] } });
    const sent = userMessage({ sessionID: "s11", text: "hi" });
    const started = Date.now();
    await send({ hooks, message: sent });
    const elapsed = Date.now() - started;
    process.kill(Number(readFileSync(pidFile, "utf8")), "SIGKILL");
    expect(notes(sent)).toEqual(["Note A"]);
    expect(elapsed).toBeLessThan(8000);
  }, 20000);

  test("a context with multi-byte text across output chunks arrives whole", async () => {
    // The 'é' characters are two bytes each, and the odd first 'a' puts a chunk boundary inside one.
    const context = "a" + "é".repeat(50000);
    const file = tempFile("wire.json");
    writeFileSync(file, JSON.stringify({ v: 1, context }));
    const hooks = await startPlugin({ hooks: { prompt: [`${zambilRun}cat '${file}'`] } });
    const sent = userMessage({ sessionID: "s10", text: "hi" });
    await send({ hooks, message: sent });
    expect(notes(sent)).toEqual([context]);
  });

  test("the session lookups forget the oldest sessions past 1000", async () => {
    const lookups: string[] = [];
    const hooks = await startPlugin({ hooks: {}, lookups });
    let sent = Promise.resolve();
    for (let index = 0; index < 1001; index += 1) {
      const message = userMessage({ sessionID: `s${index}`, text: `hi ${index}` });
      sent = sent.then(() => send({ hooks, message }));
    }
    await sent;
    expect(lookups).toHaveLength(1001);
    await send({ hooks, message: userMessage({ sessionID: "s0", text: "again" }) });
    expect(lookups.slice(-1)).toEqual(["s0"]);
    expect(lookups).toHaveLength(1002);
  });
});
