import type { Note } from "@zambil/core/note";
import type {
  CreateNoteText,
  HostResponse,
  RenameNoteText,
  SaveNoteText,
  SimulateSession,
  UsageSource,
} from "../server/host-types.ts";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import {
  routePlaygroundRequest,
  routeRequest,
  type RouteRequestOptions,
  routeSaveRequest,
} from "../server/route-request.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { Either } from "@zambil/core/either";
import { isAddressInfo } from "./is-address-info.ts";
import { join } from "node:path";
import { playgroundPath } from "../playground/playground-query.ts";
import { readBody } from "./read-body.ts";
import { filesOf } from "@zambil/core/load-repo";
import { readSearchBodies } from "../search/search-body.ts";
import { reloadPolicy } from "../page/page-shell.ts";
import type { RenderWording } from "@zambil/core/render-wording";
import type { UsageEntry } from "@zambil/core/usage-entry";
import { usedEvent } from "../usage/used-event.ts";
import { watchNotes } from "./watch-notes.ts";
import type { ReadNoteFile } from "../server/host-types.ts";

/** The most bytes a POST body may have: 1 MiB. */
const maxBodyBytes = 1_048_576;

/**
 * How long after its watchers start the host reads the repo once more. A change made between loading the
 * repo and the watch going live is never reported: on macOS a folder watch starts a few milliseconds late.
 */
const catchUpMs = 1000;

/** How long one playground replay may take before it answers 500 and the next replay may start: 30 s. */
const playgroundDeadlineMs = 30_000;

/**
 * The port (0 picks a free one), the agent tool's words, how to load the repo again, the clock, where to
 * report, this run's token, how to save a note's new text, how to create a note, and how to rename one.
 */
export interface StartHostOptions {
  port: number;
  /** The address to listen on; defaults to `127.0.0.1`. Any other address serves every Host header. */
  hostname?: string | undefined;
  token: string;
  save: SaveNoteText;
  create: CreateNoteText;
  rename: RenameNoteText;
  wording: RenderWording;
  reload: () => Either<string, ConfigurationRepo>;
  now: () => Date;
  warn: (message: string) => void;
  /** The editor bundle for `/assets/editor.js`; undefined when there is none. */
  editorScript?: string | undefined;
  /** How the playground at `/playground` replays a session; undefined means no playground. */
  simulate?: SimulateSession | undefined;
  /** How long one playground replay may take before it is abandoned; defaults to 30 s. */
  playgroundDeadlineMs?: number | undefined;
  /** The hook lines for a note just saved, by the note; undefined when there are none to give. */
  hookHint?: ((note: Note) => string | undefined) | undefined;
  /** The usage log for `/stats`, the note pages and the `used` events; undefined when there is none. */
  usage?: UsageSource | undefined;
  /** Watches the repo's note files and calls back after a change; defaults to the real folder watch. */
  watchNotes?: typeof watchNotes | undefined;
  /** Reads a note file by its path relative to the repo root; defaults to the repo's own files. */
  readNote?: ReadNoteFile | undefined;
}

/** A running host: the address to open, whether it listens on loopback only, and how to stop it. */
export interface RunningHost {
  url: string;
  loopback: boolean;
  close: () => Promise<void>;
}

/** A header's text: the first value of a repeated header, and `undefined` when it is missing. */
function headerText(value: string | string[] | undefined): string | undefined {
  const [first] = [value].flat();
  return first;
}

/** How long a replay may take: `ms` milliseconds. */
interface DeadlineOptions {
  ms: number;
}

/** Settles with `work`, or rejects when `options.ms` pass first, so one stuck replay cannot hold the queue. */
function withDeadline<T>(work: Promise<T>, options: DeadlineOptions): Promise<T> {
  const { ms } = options;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`the playground replay took over ${ms} ms`)), ms);
  });
  return Promise.race([work, deadline]).finally(() => clearTimeout(timer));
}

/** True for a bound socket address only this machine reaches: `127.x.x.x`, `::1` or `::ffff:127.x.x.x`. */
export function isLoopback(address: string): boolean {
  return address === "::1" || address.startsWith("127.") || address.startsWith("::ffff:127.");
}

/** A bound address as a URL to open writes it: a wildcard as `127.0.0.1`, an IPv6 address in brackets. */
export function urlHost(address: string): string {
  if (address === "0.0.0.0" || address === "::") return "127.0.0.1";
  return address.includes(":") ? `[${address}]` : address;
}

/**
 * Serves `repo` on `options.hostname` (127.0.0.1 by default); on loopback a foreign Host gets 403. GET `/events` streams note changes. A POST
 * goes to `routeSaveRequest` (body via `readBody`: 413, 400); a 303 reloads the repo first. GET
 * `/playground` goes to `routePlaygroundRequest` (500 on rejection). Others go to `routeRequest`.
 */
export function startHost(
  repo: ConfigurationRepo,
  options: StartHostOptions,
): Promise<RunningHost> {
  const hostname = options.hostname ?? "127.0.0.1";
  return new Promise<RunningHost>((resolve, reject) => {
    const server = createServer(handleRequest);
    const eventStreams = new Set<ServerResponse>();
    let latestRepo = repo;
    let latestBodies: ReadonlyMap<string, string> = new Map();
    let boundPort = 0;
    let boundLoopback = true;
    let boundUrlHost = "127.0.0.1";
    let stopWatching = (): void => {};
    let stopUsage = (): void => {};
    const usageEntries: UsageEntry[] = [];
    let catchUpTimer: ReturnType<typeof setTimeout> | undefined;
    let playgroundTurn: Promise<void> = Promise.resolve();

    function readNoteThroughRepo(path: string): string | undefined {
      const read = filesOf(latestRepo).io.readText(join(latestRepo.root, path));
      return read.ok ? read.value : undefined;
    }
    const readNoteFile: ReadNoteFile = options.readNote ?? readNoteThroughRepo;

    function routeOptions(): RouteRequestOptions {
      return {
        repo: latestRepo,
        read: readNoteFile,
        bodies: latestBodies,
        now: options.now(),
        wording: options.wording,
        port: boundPort,
        anyHost: !boundLoopback,
        urlHost: boundUrlHost,
        token: options.token,
        save: options.save,
        create: options.create,
        rename: options.rename,
        editorScript: options.editorScript,
        simulate: options.simulate,
        hookHint: options.hookHint,
        usage:
          options.usage === undefined
            ? undefined
            : { entries: usageEntries, sizeOf: options.usage.sizeOf },
      };
    }

    function answerPlain(request: IncomingMessage): HostResponse {
      return routeRequest(
        {
          method: request.method ?? "",
          url: request.url ?? "/",
          host: request.headers.host,
        },
        routeOptions(),
      );
    }

    /** Replays one playground session at a time, so many requests at once do not load the model at once. */
    function answerPlayground(request: IncomingMessage): Promise<HostResponse> {
      const hostRequest = {
        method: "GET",
        url: request.url ?? "/",
        host: request.headers.host,
        fetchSite: headerText(request.headers["sec-fetch-site"]),
      };
      const deadline = options.playgroundDeadlineMs ?? playgroundDeadlineMs;
      const answer = playgroundTurn.then(() =>
        withDeadline(routePlaygroundRequest(hostRequest, routeOptions()), { ms: deadline }),
      );
      playgroundTurn = answer.then(
        () => {},
        () => {},
      );
      return answer;
    }

    async function answerPost(request: IncomingMessage): Promise<HostResponse> {
      const body = await readBody(request, { limit: maxBodyBytes });
      if (!body.ok) {
        const status = body.error === "too-large" ? 413 : 400;
        const text = body.error === "too-large" ? "Payload Too Large" : "Bad Request";
        return { status, contentType: "text/plain; charset=utf-8", body: text };
      }
      const host = request.headers.host;
      const saveRequest = { method: "POST", url: request.url ?? "/", host, body: body.value };
      const answer = await routeSaveRequest(saveRequest, routeOptions());
      if (answer.status === 303) refreshRepo();
      return answer;
    }

    /** Asks routeRequest about the root page: any answer but 403 means the Host is one this host serves. */
    function isHostAllowed(request: IncomingMessage): boolean {
      const answer = routeRequest(
        { method: "GET", url: "/", host: request.headers.host },
        routeOptions(),
      );
      return answer.status !== 403;
    }

    function openEventStream(response: ServerResponse): void {
      response.writeHead(200, {
        "content-type": "text/event-stream",
        "cache-control": "no-cache",
        connection: "keep-alive",
      });
      response.flushHeaders();
      eventStreams.add(response);
      response.on("close", () => {
        eventStreams.delete(response);
      });
    }

    function sendHostResponse(response: ServerResponse, answer: HostResponse): void {
      const headers: Record<string, string> = {
        "content-type": answer.contentType,
        "content-security-policy": reloadPolicy(),
      };
      if (answer.location !== undefined) {
        headers.location = answer.location;
      }
      response.writeHead(answer.status, headers);
      response.end(answer.body);
    }

    /** Answers 500 when a POST failed (a dropped body or a throwing save); nothing was sent for it yet. */
    function sendInternalError(response: ServerResponse): void {
      sendHostResponse(response, {
        status: 500,
        contentType: "text/plain; charset=utf-8",
        body: "Internal Server Error",
      });
    }

    function requestPathname(target: string): string | undefined {
      try {
        return new URL(target, "http://127.0.0.1").pathname;
      } catch {
        return undefined;
      }
    }

    /** Answers one request; a throw while building the answer becomes a 500, so the host keeps serving. */
    function handleRequest(request: IncomingMessage, response: ServerResponse): void {
      try {
        answerRequest(request, response);
      } catch {
        if (response.headersSent) {
          response.destroy();
          return;
        }
        sendInternalError(response);
      }
    }

    function answerRequest(request: IncomingMessage, response: ServerResponse): void {
      const pathname = requestPathname(request.url ?? "/");
      if (pathname === undefined) {
        sendHostResponse(response, {
          status: 400,
          contentType: "text/plain; charset=utf-8",
          body: "Bad Request",
        });
        return;
      }
      const isEventsGet = request.method === "GET" && pathname === "/events";
      if (isEventsGet && isHostAllowed(request)) {
        openEventStream(response);
        return;
      }
      if (request.method === "POST") {
        void answerPost(request).then(
          (answer) => {
            sendHostResponse(response, answer);
          },
          () => {
            sendInternalError(response);
          },
        );
        return;
      }
      request.resume();
      const [rawPath] = (request.url ?? "/").split("?");
      if (request.method === "GET" && rawPath === playgroundPath) {
        void answerPlayground(request).then(
          (answer) => {
            sendHostResponse(response, answer);
          },
          () => {
            sendInternalError(response);
          },
        );
        return;
      }
      sendHostResponse(response, answerPlain(request));
    }

    function refreshRepo(): void {
      const reloaded = options.reload();
      if (reloaded.ok) {
        latestRepo = reloaded.value;
      } else {
        options.warn(reloaded.error);
      }
      latestBodies = readSearchBodies(latestRepo.notes, { read: readNoteFile });
    }

    function onNoteChange(): void {
      refreshRepo();
      for (const stream of eventStreams) {
        stream.write("data: change\n\n");
      }
    }

    /** Keeps the new entries and tells each open page about a note that reached the agent. */
    function onUsage(entries: readonly UsageEntry[]): void {
      usageEntries.push(...entries);
      for (const entry of entries) {
        const event = usedEvent(entry, { repo: latestRepo });
        if (event === undefined) continue;
        for (const stream of eventStreams) stream.write(event);
      }
    }

    /** Reads the log once, then watches it. A log that cannot be read is empty. */
    function watchUsage(source: UsageSource): void {
      stopUsage = source.watch(onUsage);
      void source.read().then(
        (entries) => {
          usageEntries.unshift(...entries);
        },
        () => {},
      );
    }

    function close(): Promise<void> {
      clearTimeout(catchUpTimer);
      stopWatching();
      stopUsage();
      for (const stream of eventStreams) {
        stream.end();
      }
      eventStreams.clear();
      server.closeAllConnections();
      return new Promise<void>((resolveClose) => {
        server.close(() => {
          resolveClose();
        });
      });
    }

    server.once("error", reject);
    server.listen(options.port, hostname, () => {
      const address = server.address();
      if (!isAddressInfo(address)) {
        reject(new Error("the host has no socket address"));
        return;
      }
      boundPort = address.port;
      boundLoopback = isLoopback(address.address);
      boundUrlHost = urlHost(address.address);
      latestBodies = readSearchBodies(latestRepo.notes, { read: readNoteFile });
      stopWatching = (options.watchNotes ?? watchNotes)(repo.root, {
        delayMs: 100,
        onChange: onNoteChange,
        warn: options.warn,
      });
      catchUpTimer = setTimeout(refreshRepo, catchUpMs);
      if (options.usage !== undefined) watchUsage(options.usage);
      resolve({
        url: `http://${boundUrlHost}:${boundPort}/`,
        loopback: boundLoopback,
        close,
      });
    });
  });
}
