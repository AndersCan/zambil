/**
 * Packs the npm package from the working tree, installs it with npm and with pnpm, each in an empty
 * home folder, and runs the installed zambil. It needs a network connection for the dependencies and
 * the model. CI runs it on Linux and macOS.
 */
import { delimiter, dirname, join, resolve } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  utimesSync,
} from "node:fs";
import { deepEqual } from "node:assert/strict";
import { importsBarePackage } from "./bare-import.ts";
import { tmpdir } from "node:os";

type Manager = "npm" | "pnpm";

const repoRoot = resolve(import.meta.dirname, "..");
const work = realpathSync(mkdtempSync(join(tmpdir(), "zambil-smoke-")));

function pack(): string {
  execFileSync("pnpm", ["--filter", "zambil", "pack", "--pack-destination", work], {
    cwd: repoRoot,
    stdio: "inherit",
  });
  const name = readdirSync(work).find((file) => file.endsWith(".tgz"));
  if (name === undefined) throw new Error(`pnpm pack wrote no package into ${work}`);
  return join(work, name);
}

function whichProgram(name: string): string {
  return execFileSync("sh", ["-c", `command -v ${name}`], { encoding: "utf8" }).trim();
}

interface RunOptions {
  env: Record<string, string>;
  input?: string;
}

/** Runs a program from the work folder, and stops the script with its output when it fails. */
function run(program: string, args: string[], options: RunOptions): string {
  const result = spawnSync(program, args, {
    cwd: work,
    env: options.env,
    input: options.input ?? "",
    encoding: "utf8",
  });
  if (result.status !== 0) {
    const command = [program, ...args].join(" ");
    throw new Error(`${command} exited with ${result.status}\n${result.stdout}${result.stderr}`);
  }
  return result.stdout;
}

/**
 * Makes each note look a minute old. zambil does not cache a note that changed in the last 2 seconds,
 * and on a fast machine all the commands below finish before that.
 */
function makeNotesOld(notes: string): void {
  const minuteAgo = new Date(Date.now() - 60_000);
  for (const path of readdirSync(notes, { recursive: true, encoding: "utf8" })) {
    utimesSync(join(notes, path), minuteAgo, minuteAgo);
  }
}

/** The folder of the installed `dist/main.js`, which the doctor names; pnpm's bin is a shell script. */
function doctorDistFolder(doctor: string): string | undefined {
  const root = /which runs (\S+)\/dist\/main\.js/.exec(doctor)?.[1];
  return root === undefined ? undefined : join(root, "dist");
}

/** True when the installed editor bundle exists and imports no bare package name. */
function editorBundleIsSelfContained(distFolder: string | undefined): boolean {
  if (distFolder === undefined) return false;
  const path = join(distFolder, "editor.js");
  if (!existsSync(path)) return false;
  return !importsBarePackage(readFileSync(path, "utf8"));
}

/** Installs the package with the manager into an empty home folder, and sets zambil up there. */
function smoke(manager: Manager, tarball: string, managerPath: string): void {
  const home = join(work, manager);
  const prefix = join(home, "global");
  const bin = join(prefix, "bin");
  mkdirSync(bin, { recursive: true });
  const env = {
    HOME: home,
    PATH: [bin, dirname(process.execPath), "/usr/bin", "/bin"].join(delimiter),
    PNPM_HOME: prefix,
    // The install command of the README sets this, so that Linux x64 gets no CUDA files.
    ONNXRUNTIME_NODE_INSTALL: "skip",
  };
  const install =
    manager === "npm"
      ? ["install", "--global", "--prefix", prefix, tarball]
      : ["add", "--global", tarball];
  run(managerPath, install, { env });

  const zambil = join(bin, "zambil");
  const version = run(zambil, ["--version"], { env });
  const notes = join(home, "notes");
  run(zambil, ["init", notes], { env });
  makeNotesOld(notes);
  const payload = JSON.stringify({
    hook_event_name: "UserPromptSubmit",
    prompt: "z:zambil-welcome please",
    cwd: home,
  });
  const hook = run(zambil, ["hook", "--repo", notes], { env, input: payload });
  const search = run(zambil, ["search", "does zambil work"], { env });
  const doctor = run(zambil, ["doctor"], { env });

  const result = {
    version: /^zambil \d+\.\d+\.\d+\n$/.test(version),
    // The warning for a missing note has the name too, but not the kind.
    // A line of the starter note's body, so an expired note whose hook output lacks the body fails here.
    zAddsStarterNote: hook.includes("If the user asks how to use zambil, tell them:"),
    searchFindsStarterNote: search.includes("zambil-welcome"),
    // Without a key for the bundled parser, zambil keeps no note cache, and every hook gets slower.
    keepsNoteCache: existsSync(join(home, ".cache", "zambil", "notes")),
    // The browser editor is bundled beside main.js, so it must not import a bare package name.
    editorBundle: editorBundleIsSelfContained(doctorDistFolder(doctor)),
    doctor: doctor.trimEnd().split("\n").at(-1),
  };
  deepEqual(
    result,
    {
      version: true,
      zAddsStarterNote: true,
      searchFindsStarterNote: true,
      keepsNoteCache: true,
      editorBundle: true,
      doctor: "Nothing to fix.",
    },
    `${manager}\n${doctor}`,
  );
  console.log(`ok  zambil installed with ${manager} runs`);
}

const tarball = pack();
for (const manager of ["npm", "pnpm"] as const) smoke(manager, tarball, whichProgram(manager));
rmSync(work, { recursive: true });
