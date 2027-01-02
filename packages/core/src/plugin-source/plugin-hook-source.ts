import { wireVersion } from "../plugin-wire.ts";
import { zambilCommandPattern } from "../zambil-command-pattern.ts";

/**
 * The JavaScript that a harness plugin shares with the others: it reads the hook commands in
 * `zambil.json`, runs one of them with a request on standard input, and reads zambil's wire JSON back.
 * It imports only Node built-ins, and the plugin adds its own code after it.
 */
/**
 * The shell line that runs a hook. `set -m` gives the hook its own process group in the same session, so
 * the group can still be stopped. The hook's pid is written to stderr first. When the hook reads the
 * terminal, the system stops it; the line `tty` goes to stderr, and the job waits for `USR1` (the plugin
 * has lent the terminal) and then runs `fg`. A hook still stopped when the wait ends is killed as a group.
 */
const HOOK_JOB = [
  "exec 3>&2; if (: >/dev/tty) 2>/dev/null; then exec 2>/dev/tty; fi; set -m; exec 2>&3 3>&-",
  "trap go=1 USR1",
  '/bin/sh -c \'echo $$ >&2; exec /bin/sh -c "$1" 2>/dev/null\' sh "$1" <&0 & wait $!; s=$?',
  // Without ps (or with it failing), the group cannot be compared with the terminal's, so the stop is taken as a terminal read.
  'if [ -n "$(jobs -s)" ]; then set -- $(ps -o pgid= -o tpgid= -p $$ 2>/dev/null); if [ -z "$1" ] || [ "$1" = "$2" ]; then echo tty >&2',
  'while [ -z "$go" ] && kill -0 "$PPID" 2>/dev/null && kill -0 -- "-$!" 2>/dev/null; do sleep 0.02; done',
  '[ -n "$go" ] && fg >/dev/null 2>/dev/tty; s=$?; fi',
  // The hook is a process group: its children can outlive the leader that wait reaped, so after a kill poll the group until it is empty (bounded, since an init that does not reap leaves zombies in it).
  '[ -n "$(jobs -s)" ] && { kill -KILL -- "-$!"; s=137; }; n=0; while [ "$s" = 137 ] && [ $n -lt 100 ] && kill -0 -- "-$!" 2>/dev/null; do n=$((n+1)); sleep 0.02; done; fi',
  "exit $s",
].join("\n");

export function pluginHookSource(settingsPath: string): string {
  return `import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const SETTINGS_PATH = ${JSON.stringify(settingsPath)};
const BASH = ["/bin/bash", "/usr/bin/bash"].find((path) => existsSync(path));
const JOB = ${JSON.stringify(HOOK_JOB)};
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

function commandsOf(hooks, name) {
  const commands = hooks[name];
  return Array.isArray(commands)
    ? commands.filter((command) => typeof command === "string" && ZAMBIL_COMMAND.test(command))
    : [];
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

function spawnHook(command, cwd) {
  if (BASH === undefined) {
    const child = spawn("/bin/sh", ["-c", command], { cwd, detached: true, stdio: ["pipe", "pipe", "ignore"] });
    return { child, group: child.pid };
  }
  const child = spawn(BASH, ["-p", "-c", JOB, "bash", command], { cwd, stdio: ["pipe", "pipe", "pipe"] });
  return { child, group: undefined };
}

function runHook(command, request, cwd, lendTerminal) {
  return new Promise((resolve) => {
    let spawned;
    try {
      spawned = spawnHook(command, cwd);
    } catch {
      // A command that Node cannot spawn, for example one with a NUL byte, answers nothing; the other hooks still run.
      resolve(undefined);
      return;
    }
    const { child } = spawned;
    let group = spawned.group;
    let takeBack;
    let isLent = false;
    let isFinished = false;
    if (child.stderr) {
      // Bash can print a warning before the hook's pid, so the first line of only digits is the group.
      let pending = "";
      child.stderr.on("data", (chunk) => {
        const lines = (pending + chunk).split("\\n");
        pending = lines.pop();
        if (lines.includes("tty") && !isLent) lend();
        if (group !== undefined) return;
        const digits = lines.find((line) => /^\\d+$/.test(line));
        if (digits !== undefined) group = Number(digits);
      });
    }
    const chunks = [];
    let hasExited = false;
    const killHook = () => {
      try {
        if (group === undefined) child.kill("SIGKILL");
        else process.kill(-group, "SIGKILL");
      } catch {
        // The group has already exited.
      }
    };
    const lend = async () => {
      if (lendTerminal === undefined) {
        killHook();
        return;
      }
      isLent = true;
      const giveBack = await lendTerminal();
      if (isFinished) {
        giveBack();
        return;
      }
      takeBack = giveBack;
      child.kill("SIGUSR1");
    };
    const finish = (value) => {
      clearTimeout(timer);
      if (takeBack !== undefined) {
        if (child.exitCode === null && child.signalCode === null) {
          child.once("exit", () => finish(value));
          return;
        }
        takeBack();
        takeBack = undefined;
      }
      isFinished = true;
      runningHooks.delete(killHook);
      if (runningHooks.size === 0) unwatchHarness();
      // A process that the hook left behind may still hold stdout open, so do not wait for close.
      child.stdout.destroy();
      child.stderr?.destroy();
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
