import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { routeRequest, type RouteRequestOptions } from "../server/route-request.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { Either } from "@zambil/core/either";
import type { HostResponse } from "../server/host-types.ts";
import { isAddressInfo } from "./is-address-info.ts";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { reloadPolicy } from "../page/page-shell.ts";
import type { RenderWording } from "@zambil/core/render-wording";
import { watchNotes } from "./watch-notes.ts";

/** The port (0 picks a free one), the agent tool's words, how to load the repo again, the clock, and where to report. */
export interface StartHostOptions {
  port: number;
  wording: RenderWording;
  reload: () => Either<string, ConfigurationRepo>;
  now: () => Date;
  warn: (message: string) => void;
}

/** A running host: the address to open, and how to stop it. */
export interface RunningHost {
  url: string;
  close: () => Promise<void>;
}

/**
 * Serves `repo` on 127.0.0.1 only; `url` is built from the bound address. A request with a foreign Host
 * gets 403 on every path. GET `/events` stays open and sends one message per change `watchNotes`
 * reports; other requests go to `routeRequest` with the latest repo, loaded again per change (a
 * failed load or watch goes to `warn`). `close` ends every stream.
 */
export function startHost(
  repo: ConfigurationRepo,
  options: StartHostOptions,
): Promise<RunningHost> {
  return new Promise<RunningHost>((resolve, reject) => {
    const server = createServer(handleRequest);
    const eventStreams = new Set<ServerResponse>();
    let latestRepo = repo;
    let boundPort = 0;
    let stopWatching = (): void => {};

    function readNoteFile(path: string): string | undefined {
      try {
        return readFileSync(join(latestRepo.root, path), "utf8");
      } catch {
        return undefined;
      }
    }

    function routeOptions(): RouteRequestOptions {
      return {
        repo: latestRepo,
        read: readNoteFile,
        now: options.now(),
        wording: options.wording,
        port: boundPort,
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

    function requestPathname(target: string): string | undefined {
      try {
        return new URL(target, "http://127.0.0.1").pathname;
      } catch {
        return undefined;
      }
    }

    function handleRequest(request: IncomingMessage, response: ServerResponse): void {
      request.resume();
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
      sendHostResponse(response, answerPlain(request));
    }

    function onNoteChange(): void {
      const reloaded = options.reload();
      if (reloaded.ok) {
        latestRepo = reloaded.value;
      } else {
        options.warn(reloaded.error);
      }
      for (const stream of eventStreams) {
        stream.write("data: change\n\n");
      }
    }

    function close(): Promise<void> {
      stopWatching();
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
    server.listen(options.port, "127.0.0.1", () => {
      const address = server.address();
      if (!isAddressInfo(address)) {
        reject(new Error("the host has no socket address"));
        return;
      }
      boundPort = address.port;
      stopWatching = watchNotes(repo.root, {
        delayMs: 100,
        onChange: onNoteChange,
        warn: options.warn,
      });
      resolve({ url: `http://${address.address}:${boundPort}/`, close });
    });
  });
}
