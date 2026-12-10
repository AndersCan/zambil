import { zambilCommandPattern } from "@zambil/core/zambil-command-pattern";

/** The first line of every extension that zambil writes. A file without it is the user's, and zambil never touches it. */
export const ZAMBIL_EXTENSION_MARKER =
  "// zambil: brings up your notes in Pi. Written by `zambil install --harness pi`; edits are overwritten.";

export interface PiExtensionOptions {
  /** The `zambil.json` file that holds the hook commands. */
  settingsPath: string;
}

/**
 * The extension source that `zambil install --harness pi` writes. It imports only Node built-ins. Pi
 * has no hook that runs before the first prompt, so zambil's `session-start` notes come with the first
 * prompt of each session, as its `before_agent_start` message, followed by the `prompt` notes. It fails
 * open: any error leaves the prompt as it was.
 */
export function piExtension(options: PiExtensionOptions): string {
  return `${ZAMBIL_EXTENSION_MARKER}
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";

const SETTINGS_PATH = ${JSON.stringify(options.settingsPath)};
const ZAMBIL_COMMAND = new RegExp(${JSON.stringify(zambilCommandPattern.source)});
const WIRE_VERSION = 1;
const TIMEOUT_MS = 10000;
const MAX_REMEMBERED = 1000;
const startedSessions = new Set();

function readHooks() {
  try {
    const settings = JSON.parse(readFileSync(SETTINGS_PATH, "utf8"));
    return (settings && settings.hooks) || {};
  } catch {
    return undefined;
  }
}

function commandOf(hooks, name) {
  const commands = hooks[name];
  return Array.isArray(commands)
    ? commands.find((command) => typeof command === "string" && ZAMBIL_COMMAND.test(command))
    : undefined;
}

function runHook(command, request, cwd) {
  return new Promise((resolve) => {
    const child = spawn("/bin/sh", ["-c", command], { cwd, stdio: ["pipe", "pipe", "ignore"] });
    const chunks = [];
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(undefined);
    }, TIMEOUT_MS);
    child.stdin.on("error", () => {});
    child.stdout.on("data", (chunk) => chunks.push(chunk));
    child.on("error", () => finish(undefined));
    child.on("close", (code) => finish(code === 0 ? Buffer.concat(chunks).toString("utf8") : undefined));
    child.stdin.end(JSON.stringify(request));
  });
}

function contextOf(stdout) {
  if (stdout === undefined) return "";
  let output;
  try {
    output = JSON.parse(stdout);
  } catch {
    return "";
  }
  const isWire = output && output.v === WIRE_VERSION && typeof output.context === "string";
  return isWire ? output.context : "";
}

async function notesFor(hooks, name, request, cwd) {
  const command = commandOf(hooks, name);
  if (command === undefined) return { text: "", answered: true };
  const stdout = await runHook(command, request, cwd);
  return { text: contextOf(stdout), answered: stdout !== undefined };
}

export default function zambil(pi) {
  pi.on("before_agent_start", async (event, ctx) => {
    if (typeof event.prompt !== "string") return undefined;
    try {
      const hooks = readHooks();
      if (hooks === undefined) return undefined;
      const sessionId = ctx.sessionManager.getSessionId();
      const cwd = ctx.cwd;
      const texts = [];
      if (!startedSessions.has(sessionId)) {
        const start = await notesFor(hooks, "session-start", { v: WIRE_VERSION, hook: "session-start", sessionId, source: "startup", cwd }, cwd);
        texts.push(start.text);
        // A session counts as started only once its start hook has answered, so a failed start is run again.
        if (start.answered) {
          if (startedSessions.size >= MAX_REMEMBERED) startedSessions.delete(startedSessions.values().next().value);
          startedSessions.add(sessionId);
        }
      }
      const prompt = await notesFor(hooks, "prompt", { v: WIRE_VERSION, hook: "prompt", sessionId, prompt: event.prompt, cwd }, cwd);
      texts.push(prompt.text);
      const content = texts.filter((text) => text !== "").join("\\n\\n");
      if (content === "") return undefined;
      return { message: { customType: "zambil", content, display: false } };
    } catch {
      // The prompt goes on unchanged when zambil cannot answer.
      return undefined;
    }
  });
}
`;
}

/** Whether an extension file's text is one that zambil wrote, by its first line. */
export function isZambilExtension(text: string): boolean {
  return text.split("\n", 1)[0] === ZAMBIL_EXTENSION_MARKER;
}
