import type { Command, CommandRunOptions, ExitCode } from "../command.ts";
import type * as NoteSearchModule from "@zambil/embed/open-note-search";
import { join as joinPath, resolve as resolvePath } from "node:path";
import { parseCommandArgs, repoOptionHelp, sharedOptions } from "../parse-command-args.ts";
import { type RunningHost, startHost } from "@zambil/host/start-host";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { filesOf } from "@zambil/core/load-repo";
import { createNoteText } from "./create-note-text.ts";
import { findProjectPlace } from "@zambil/core/project-place";
import { findSimilarNotes } from "../hook-engine/similar/find-similar-notes.ts";
import { hostInstallHint } from "../save/install-hint.ts";
import { indexHint } from "../index/index-hint.ts";
import { hostUsage } from "../usage/host-usage.ts";
import { loadWording } from "../load/load-wording.ts";
import { noteSearchOnce } from "./note-search-once.ts";
import { openRepo } from "../open-repo.ts";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { isValidUtf8 } from "../rename/rename-command.ts";
import { renameNoteText } from "./rename-note-text.ts";
import { repoFiles } from "@zambil/core/repo-files";
import { saveNoteText } from "./save-note-text.ts";
import { simulateHandler } from "../playground/simulate-handler.ts";
import { updateIndex } from "../save/update-index.ts";
import { wrap } from "@zambil/core/either";

/** The port `zambil host` serves on when `--port` is not given. */
export const defaultPort = 4567;

/** The reads `runHost` makes beyond its arguments. A test can replace them. */
export interface HostFiles {
  /** The browser editor bundle, or undefined when it cannot be read: the Edit page is then a plain textarea. */
  readEditorScript: () => Promise<string | undefined>;
  /** Opens the search model; a test can count the opens. Defaults to the real `openNoteSearch`. */
  openNoteSearch?: typeof NoteSearchModule.openNoteSearch;
}

/** Where the editor bundle is, given the file and folder of the module that asks. */
export interface ModuleLocation {
  filename: string;
  dirname: string;
}

/** The browser editor bundle. Built, it sits beside `main.js`; from source, in the package's `dist`. */
export function editorBundlePath(location: ModuleLocation): string {
  const isSourceTree = location.filename.endsWith(".ts");
  return resolvePath(location.dirname, isSourceTree ? "../../dist/editor.js" : "./editor.js");
}

const editorPath = editorBundlePath({
  filename: import.meta.filename,
  dirname: import.meta.dirname,
});

/** Opens the real search model, loading its module only when asked. */
function unsafeOpenNoteSearch(
  ...args: Parameters<typeof NoteSearchModule.openNoteSearch>
): ReturnType<typeof NoteSearchModule.openNoteSearch> {
  return import("@zambil/embed/open-note-search").then((search) => search.openNoteSearch(...args));
}

/** Reads the editor bundle from disk; undefined when it is missing. */
function unsafeReadEditorScript(): Promise<string | undefined> {
  return readFile(editorPath, "utf8").catch(() => undefined);
}

const defaultHostFiles: HostFiles = {
  readEditorScript: unsafeReadEditorScript,
};

/**
 * Runs `zambil host`: opens the repo as other commands do (`--repo`), starts the host on `--host` and `--port`,
 * prints `zambil host: <url>`, serves until SIGINT or SIGTERM, then stops and returns 0. A bad flag,
 * a port outside 0–65535, an empty `--host` or no repo returns 2; a port in use returns 1. Both print the reason.
 */
export async function runHost(
  options: CommandRunOptions,
  files: HostFiles = defaultHostFiles,
): Promise<ExitCode> {
  const { output } = options;
  const parsed = parseCommandArgs({
    args: options.args,
    options: hostOptions,
    allowPositionals: false,
  });
  if (!parsed.ok) {
    output.error(`${parsed.error}\n${hostCommand.usage}\n`);
    return 2;
  }
  const { values } = parsed.value;
  const port = parsePort(values.port);
  if (port === undefined) {
    output.error(
      `zambil host: --port needs a whole number from 0 to ${maxPort}.\n${hostCommand.usage}\n`,
    );
    return 2;
  }
  const hostname = values.host ?? defaultHostname;
  if (hostname.trim() === "") {
    output.error(`zambil host: --host needs an address, such as 0.0.0.0.\n${hostCommand.usage}\n`);
    return 2;
  }
  const repo = openRepo({ flag: values.repo, config: options.config, files: options.files });
  if (!repo.ok) {
    output.error(`${repo.error}\n`);
    return 2;
  }
  const wording = loadWording({ repo: values.repo === undefined ? undefined : repo.value.root });
  const install = await hostInstallHint(repo.value, {
    config: options.config,
    load: () => openRepo({ flag: values.repo, config: options.config, files: options.files }),
    repoFlag: values.repo,
  });
  const openNoteSearch = files.openNoteSearch ?? unsafeOpenNoteSearch;
  const openSearch = noteSearchOnce(() =>
    openNoteSearch(options.config.environment, {
      report: () => undefined,
      download: "never",
    }),
  );
  /** One model for the life of the host: opening it blocks the server for most of a second. */
  function loadEmbedder(): Promise<{ openNoteSearch: typeof openSearch }> {
    return Promise.resolve({ openNoteSearch: openSearch });
  }
  const writes = {
    reload: () => openRepo({ flag: values.repo, config: options.config, files: options.files }),
    index: (loaded: ConfigurationRepo) =>
      updateIndex(loaded, { config: options.config, loadEmbedder }),
    now: () => new Date(),
    warn: (message: string) => output.error(`${message}\n`),
  };
  const noteFiles = repoFiles(repo.value.root, filesOf(repo.value));
  const repoRoot = repo.value.root;
  function readRepoFile(path: string): string | undefined {
    return readTextOrUndefined(joinPath(repoRoot, path));
  }
  function isUtf8RepoFile(path: string): boolean {
    return isUtf8File(joinPath(repoRoot, path));
  }
  const started = await wrap(
    startHost(repo.value, {
      port,
      hostname,
      token: randomBytes(16).toString("hex"),
      save: saveNoteText(writes),
      create: (request) => createNoteText(request, writes),
      rename: (note, request) =>
        renameNoteText(
          { note, ...request },
          { ...writes, read: readRepoFile, isUtf8: isUtf8RepoFile, files: noteFiles },
        ),
      wording,
      reload: install.reload,
      hookHint: install.hookHint,
      now: () => new Date(),
      warn: (message) => output.error(`${message}\n`),
      editorScript: await files.readEditorScript(),
      simulate: simulateHandler({
        environment: options.config.environment,
        now: () => new Date(),
        findPlace: (folder) => findProjectPlace(folder, { home: options.config.environment.home }),
        findSimilarNotes: (searched, similar) =>
          findSimilarNotes(searched, { ...similar, loadEmbedder }),
        indexHint: indexHint(values.repo),
      }),
      usage: hostUsage({ environment: options.config.environment, wording }),
    }),
  );
  if (!started.ok) {
    output.error(`${describeListenError({ error: started.error, port })}\n`);
    return 1;
  }
  const running: RunningHost = started.value;
  const stopped = waitForStop();
  output.write(`zambil host: ${new URL(running.url).origin}\n`);
  if (!running.loopback) {
    output.error(
      `zambil host: listening on ${hostname}; anyone who can reach this port can read and edit your notes.\n`,
    );
  }
  await stopped;
  await running.close();
  return 0;
}

function unsafeReadBytes(absolutePath: string): Buffer {
  return readFileSync(absolutePath);
}

/** How to read a file's bytes; defaults to reading the disk. */
interface ReadBytesOptions {
  readBytes?: (path: string) => Buffer;
}

/** A file's text (invalid UTF-8 bytes read as replacement characters), or undefined when it cannot be read. */
export function readTextOrUndefined(
  absolutePath: string,
  options: ReadBytesOptions = {},
): string | undefined {
  const readBytes = options.readBytes ?? unsafeReadBytes;
  try {
    return readBytes(absolutePath).toString("utf8");
  } catch {
    return undefined;
  }
}

/** Whether a file's bytes are valid UTF-8. False when it cannot be read. */
export function isUtf8File(absolutePath: string, options: ReadBytesOptions = {}): boolean {
  const readBytes = options.readBytes ?? unsafeReadBytes;
  try {
    return isValidUtf8(readBytes(absolutePath));
  } catch {
    return false;
  }
}

const hostOptions = {
  ...sharedOptions,
  port: { type: "string" },
  host: { type: "string" },
} as const;

/** The address `zambil host` listens on when `--host` is not given. */
const defaultHostname = "127.0.0.1";

const maxPort = 65535;

/** The port from `--port`, or the default when it is not given. Undefined when it is not a whole number from 0 to 65535. */
function parsePort(text: string | undefined): number | undefined {
  if (text === undefined) return defaultPort;
  if (!/^\d+$/.test(text)) return undefined;
  const port = Number(text);
  return port <= maxPort ? port : undefined;
}

/** Resolves once SIGINT or SIGTERM arrives, and removes the listener for the other signal. */
function waitForStop(): Promise<void> {
  return new Promise<void>((resolve) => {
    function stop(): void {
      process.off("SIGINT", stop);
      process.off("SIGTERM", stop);
      resolve();
    }
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  });
}

/** The error from starting the host, and the port it asked for. */
export interface ListenFailure {
  error: unknown;
  port: number;
}

/** The `code` a system error carries, such as `EADDRINUSE`. Undefined for anything else. */
function errorCode(error: unknown): unknown {
  return Reflect.get(Object(error), "code");
}

/** The line that says why the host did not start on its port: in use, or the error as text. */
export function describeListenError(failure: ListenFailure): string {
  const { error, port } = failure;
  const isInUse = errorCode(error) === "EADDRINUSE";
  if (isInUse) {
    return `zambil host: port ${port} is in use`;
  }
  return `zambil host: ${String(error)}`;
}

/** `zambil host`: a local web page that shows each note as Obsidian does and as the agent reads it. */
export const hostCommand: Command = {
  summary: "Serve a local page that shows your notes and what the agent reads",
  usage: "Usage: zambil host [--port <number>] [--host <address>] [--repo <path>]",
  details:
    "zambil host listens on 127.0.0.1 unless --host says otherwise, and runs until you press Ctrl-C. Each note page shows the note as Obsidian does beside the text an agent gets, and reloads when a note changes.",
  options: [
    {
      flag: "--port <number>",
      text: `The port to listen on. Default: ${defaultPort}. 0 picks a free one.`,
    },
    {
      flag: "--host <address>",
      text: `The address to listen on. Default: ${defaultHostname}. 0.0.0.0 serves every interface, for example inside a container; anyone who reaches it can edit notes.`,
    },
    repoOptionHelp,
  ],
  run: runHost,
};
