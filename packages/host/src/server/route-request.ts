import type { HostRequest, HostResponse, NoteSummary, ReadNoteFile } from "./host-types.ts";
import { notePath, routeNote } from "./route-notes.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { Note } from "@zambil/core/note";
import { noteListPage } from "../page/note-list-page.ts";
import { notePage } from "../page/note-page.ts";
import { noteView } from "./note-view.ts";
import { pageShell } from "../page/page-shell.ts";
import type { RenderWording } from "@zambil/core/render-wording";

/** The loaded repo, how to read a note file now, the clock, the agent tool's words and the bound port. */
export interface RouteRequestOptions {
  repo: ConfigurationRepo;
  read: ReadNoteFile;
  now: Date;
  wording: RenderWording;
  port: number;
}

interface PlainAnswerOptions {
  status: number;
  message: string;
}

const htmlContentType = "text/html; charset=utf-8";
const plainContentType = "text/plain; charset=utf-8";

/**
 * Answers one request with a page. No Host, or one other than `127.0.0.1:<port>` or `localhost:<port>`
 * (case ignored), gives 403; a method other than GET 405. `/` lists notes by the query's `tag` and
 * `hook`; a note path shows that note, 400 if it does not decode, 404 if no note or file.
 */
export function routeRequest(request: HostRequest, options: RouteRequestOptions): HostResponse {
  const allowedHosts = [`127.0.0.1:${options.port}`, `localhost:${options.port}`];
  if (request.host === undefined || !allowedHosts.includes(request.host.toLowerCase())) {
    return plainAnswer({ status: 403, message: "Forbidden" });
  }
  if (request.method !== "GET") {
    return plainAnswer({ status: 405, message: "Method Not Allowed" });
  }
  const url = new URL(request.url, "http://host");
  if (url.pathname === "/") return listingAnswer(url, options);
  return noteAnswer(url.pathname, options);
}

function plainAnswer(options: PlainAnswerOptions): HostResponse {
  return { status: options.status, contentType: plainContentType, body: options.message };
}

function listingAnswer(url: URL, options: RouteRequestOptions): HostResponse {
  const body = noteListPage(options.repo.notes.map(summarize), {
    tag: url.searchParams.get("tag") ?? undefined,
    hook: url.searchParams.get("hook") ?? undefined,
  });
  return {
    status: 200,
    contentType: htmlContentType,
    body: pageShell("Notes", { body, reload: true }),
  };
}

function noteAnswer(pathname: string, options: RouteRequestOptions): HostResponse {
  const routed = routeNote(pathname, { notes: options.repo.notes });
  if (!routed.ok) return plainAnswer({ status: 400, message: "Bad Request" });
  const note = routed.value;
  if (note === undefined) return plainAnswer({ status: 404, message: "Not Found" });
  const content = options.read(note.path);
  if (content === undefined) return plainAnswer({ status: 404, message: "Not Found" });
  const view = noteView(note, {
    repo: options.repo,
    content,
    now: options.now,
    wording: options.wording,
  });
  return {
    status: 200,
    contentType: htmlContentType,
    body: pageShell(note.name, { body: notePage(view), reload: true }),
  };
}

function summarize(note: Note): NoteSummary {
  return {
    name: note.name,
    href: notePath(note),
    description: note.description,
    tags: note.tags,
    hooks: note.hooks,
  };
}
