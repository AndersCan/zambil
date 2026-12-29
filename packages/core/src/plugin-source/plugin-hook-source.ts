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
const ENDING_SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"];
const MAX_REMEMBERED = 1000;

function readHooks() {
  try {
    // Some Windows editors start a file with a byte order mark, which JSON does not allow.
    const settings = JSON.parse(readFileSync(SETTINGS_PATH, "utf8").replace(/^\\uFEFF/, ""));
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

const runningHooks = new Set();

function killRunningHooks() {
  for (const killHook of runningHooks) killHook();
}

function onHarnessSignal(signal) {
  killRunningHooks();
  process.off(signal, onHarnessSignal);
  // A listener stops the signal from ending the harness. With no other listener, let it do that now.
  if (process.listenerCount(signal) === 0) process.kill(process.pid, signal);
}

function unwatchHarness() {
  process.off("exit", killRunningHooks);
  for (const signal of ENDING_SIGNALS) process.off(signal, onHarnessSignal);
}

function watchHarness() {
  unwatchHarness();
  process.on("exit", killRunningHooks);
  for (const signal of ENDING_SIGNALS) process.on(signal, onHarnessSignal);
}

function isWholeJson(text) {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

function runHook(command, request, cwd) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn("/bin/sh", ["-c", command], { cwd, detached: true, stdio: ["pipe", "pipe", "ignore"] });
    } catch {
      // A command that Node cannot spawn, for example one with a NUL byte, answers nothing; the other hooks still run.
      resolve(undefined);
      return;
    }
    const chunks = [];
    let hasExited = false;
    const killHook = () => {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        // The group has already exited.
      }
    };
    const finish = (value) => {
      clearTimeout(timer);
      runningHooks.delete(killHook);
      if (runningHooks.size === 0) unwatchHarness();
      // A process that the hook left behind may still hold stdout open, so do not wait for close.
      child.stdout.destroy();
      resolve(value);
    };
    const timer = setTimeout(() => {
      killHook();
      finish(undefined);
    }, TIMEOUT_MS);
    const finishIfAnswered = () => {
      const stdout = Buffer.concat(chunks).toString("utf8");
      if (hasExited && isWholeJson(stdout)) finish(stdout);
    };
    // The hook has a process group of its own, so a signal to the group of the harness does not reach it.
    runningHooks.add(killHook);
    watchHarness();
    child.stdin.on("error", () => {});
    child.stdout.on("data", (chunk) => {
      chunks.push(chunk);
      finishIfAnswered();
    });
    child.on("error", () => finish(undefined));
    child.on("exit", (code) => {
      hasExited = code === 0;
      if (hasExited) finishIfAnswered();
      else finish(undefined);
    });
    child.on("close", () => finish(undefined));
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
