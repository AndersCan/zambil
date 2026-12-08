import { zambilCommandPattern } from "@zambil/core/zambil-command-pattern";

/** The first line of every plugin that zambil writes. A file without it is the user's, and zambil never touches it. */
export const ZAMBIL_PLUGIN_MARKER =
  "// zambil: brings up your notes in OpenCode. Written by `zambil install --harness opencode`; edits are overwritten.";

export interface OpencodePluginOptions {
  /** The `zambil.json` file that holds the hook commands. */
  settingsPath: string;
}

/**
 * The plugin source that `zambil install --harness opencode` writes. It imports only Node built-ins,
 * and it runs the hook commands that `zambil.json` connects for each user message, so OpenCode needs no package.
 * It fails open: any error leaves the user's message as it was.
 */
export function opencodePlugin(options: OpencodePluginOptions): string {
  return `${ZAMBIL_PLUGIN_MARKER}
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";

const SETTINGS_PATH = ${JSON.stringify(options.settingsPath)};
const ZAMBIL_COMMAND = new RegExp(${JSON.stringify(zambilCommandPattern.source)});
const WIRE_VERSION = 1;
const TIMEOUT_MS = 10000;
const MAX_REMEMBERED = 1000;
const parentIds = new Map();
const seenSessions = new Set();
const handledMessages = new Set();
let partCount = 0;

function evictOldest(collection) {
  if (collection.size >= MAX_REMEMBERED) collection.delete(collection.keys().next().value);
}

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

async function parentOf(client, sessionID) {
  if (!parentIds.has(sessionID)) {
    const result = await client.session.get({ path: { id: sessionID } });
    evictOldest(parentIds);
    parentIds.set(sessionID, (result.data && result.data.parentID) ?? null);
  }
  return parentIds.get(sessionID);
}

function runHook(command, request, cwd) {
  return new Promise((resolve) => {
    const child = spawn("/bin/sh", ["-c", command], { cwd, detached: true, stdio: ["pipe", "pipe", "ignore"] });
    const chunks = [];
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        // The group has already exited.
      }
      // A grandchild that left the group may still hold stdout open, so do not wait for close.
      child.stdout.destroy();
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

function notePart(text, input, output) {
  partCount += 1;
  return {
    type: "text",
    text,
    synthetic: true,
    id: "prt_zambil_" + Date.now() + "_" + partCount,
    sessionID: input.sessionID,
    messageID: output.message.id,
  };
}

async function addNotes(client, directory, input, output) {
  const sessionID = input.sessionID;
  if (!sessionID) return;
  const hooks = readHooks();
  if (hooks === undefined) return;
  const parentID = await parentOf(client, sessionID);
  const isFirst = !seenSessions.has(sessionID);
  const prompt = output.parts
    .filter((part) => part.type === "text" && !part.synthetic)
    .map((part) => part.text)
    .join("\\n");
  const steps = [];
  if (parentID !== null) {
    if (isFirst) {
      steps.push({
        name: "subagent-start",
        request: { v: WIRE_VERSION, hook: "subagent-start", sessionId: parentID, agentId: sessionID, cwd: directory },
      });
    }
  } else {
    if (isFirst) {
      steps.push({
        name: "session-start",
        request: { v: WIRE_VERSION, hook: "session-start", sessionId: sessionID, source: "startup", cwd: directory },
      });
    }
    steps.push({
      name: "prompt",
      request: { v: WIRE_VERSION, hook: "prompt", sessionId: sessionID, prompt, cwd: directory },
    });
  }
  let started = !isFirst;
  for (const step of steps) {
    const command = commandOf(hooks, step.name);
    if (command === undefined) continue;
    const stdout = await runHook(command, step.request, directory);
    if (step.name !== "prompt" && stdout !== undefined) started = true;
    const text = contextOf(stdout);
    if (text !== "") output.parts.push(notePart(text, input, output));
  }
  // A session counts as started only once its start hook has answered, so a failed start is run again.
  if (started) {
    evictOldest(seenSessions);
    seenSessions.add(sessionID);
  }
}

export const ZambilPlugin = async ({ client, directory }) => ({
  "chat.message": async (input, output) => {
    try {
      const messageID = output.message && output.message.id;
      if (messageID !== undefined) {
        if (handledMessages.has(messageID)) return;
        evictOldest(handledMessages);
        handledMessages.add(messageID);
      }
      await addNotes(client, directory, input, output);
    } catch {
      // The user's message goes on unchanged when zambil cannot answer.
    }
  },
});
`;
}

/** Whether a plugin file's text is one that zambil wrote, by its first line. */
export function isZambilPlugin(text: string): boolean {
  return text.split("\n", 1)[0] === ZAMBIL_PLUGIN_MARKER;
}
