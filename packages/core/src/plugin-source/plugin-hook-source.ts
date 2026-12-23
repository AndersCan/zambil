import { wireVersion } from "../plugin-wire.ts";
import { zambilCommandPattern } from "../zambil-command-pattern.ts";

/**
 * The JavaScript that a harness plugin shares with the others: it reads the hook commands in
 * `zambil.json`, runs one of them with a request on standard input, and reads zambil's wire JSON back.
 * It imports only Node built-ins, and the plugin adds its own code after it.
 */
export function pluginHookSource(settingsPath: string): string {
  return `import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";

const SETTINGS_PATH = ${JSON.stringify(settingsPath)};
const ZAMBIL_COMMAND = new RegExp(${JSON.stringify(zambilCommandPattern.source)});
const WIRE_VERSION = ${wireVersion};
const TIMEOUT_MS = 10000;
const EXIT_GRACE_MS = 250;
const MAX_REMEMBERED = 1000;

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
    const child = spawn("/bin/sh", ["-c", command], { cwd, detached: true, stdio: ["pipe", "pipe", "ignore"] });
    const chunks = [];
    let settled = false;
    let exitTimer;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(exitTimer);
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
    const answerOf = (code) => (code === 0 ? Buffer.concat(chunks).toString("utf8") : undefined);
    child.on("exit", (code) => {
      // A process that the command left in the background may still hold stdout open, so close may never come.
      exitTimer = setTimeout(() => {
        child.stdout.destroy();
        finish(answerOf(code));
      }, EXIT_GRACE_MS);
    });
    child.on("close", (code) => finish(answerOf(code)));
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
}`;
}
