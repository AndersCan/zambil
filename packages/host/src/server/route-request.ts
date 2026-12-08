import { buildNoteTree, type NoteFolder, type PlacedNote } from "../nav/note-tree.ts";
import { filterForm, noteListPage } from "../page/note-list-page.ts";
import { folderPath, notePath, routeFolder, routeNote } from "./route-notes.ts";
import type { HostRequest, HostResponse, NoteSummary, ReadNoteFile } from "./host-types.ts";
import { renderNoteTree, type RenderNoteTreeOptions } from "../nav/render-note-tree.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { folderPage } from "../nav/folder-page.ts";
import type { Note } from "@zambil/core/note";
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

/**
 * Answers one request with a page, or a plain-text error. The Host and method checks run before routing,
 * and the sidebar always lists every note of the repo.
 */
export function routeRequest(request: HostRequest, options: RouteRequestOptions): HostResponse {
  if (!isAllowedHost(request.host, { port: options.port })) {
    return plain(403, { text: "Forbidden" });
  }
  if (request.method !== "GET") return plain(405, { text: "Method Not Allowed" });
  const { path, query } = splitUrl(request.url);
  const params = new URLSearchParams(query);
  const tag = params.get("tag") ?? "";
  const hook = params.get("hook") ?? "";
  const tree = buildNoteTree(options.repo.notes.map(placedOf));
  if (isFolderPath(path)) {
    const hasFilter = tag !== "" || hook !== "";
    if (hasFilter) return noteListResponse({ tag, hook }, { options, tree });
    return folderResponse(path, tree);
  }
  return noteResponse(path, { options, tree });
}

interface NoteListFilters {
  tag: string;
  hook: string;
}

interface ResponseContext {
  options: RouteRequestOptions;
  tree: NoteFolder;
}

function noteListResponse(filters: NoteListFilters, context: ResponseContext): HostResponse {
  const { options, tree } = context;
  const body = noteListPage(options.repo.notes.map(summaryOf), filters);
  return htmlPage({
    title: "Notes",
    body,
    tree,
    current: { currentHref: undefined, currentFolder: undefined },
  });
}

function folderResponse(path: string, tree: NoteFolder): HostResponse {
  const routed = routeFolder(path, { tree });
  if (!routed.ok) return plain(400, { text: "Bad Request" });
  const folder = routed.value;
  if (folder === undefined) return plain(404, { text: "Not Found" });
  const body = folderPage(folder, {
    folderHref: folderPath,
    filterForm: filterForm({ tag: "", hook: "" }),
  });
  const title = folder.name === "" ? "Notes" : folder.name;
  return htmlPage({
    title,
    body,
    tree,
    current: { currentHref: undefined, currentFolder: folder.path },
  });
}

function noteResponse(path: string, context: ResponseContext): HostResponse {
  const { options, tree } = context;
  const routed = routeNote(path, { notes: options.repo.notes });
  if (!routed.ok) return plain(400, { text: "Bad Request" });
  const note = routed.value;
  if (note === undefined) return plain(404, { text: "Not Found" });
  const content = options.read(note.path);
  if (content === undefined) return plain(404, { text: "Not Found" });
  const view = noteView(note, {
    repo: options.repo,
    content,
    now: options.now,
    wording: options.wording,
  });
  return htmlPage({
    title: note.name,
    body: notePage(view),
    tree,
    current: { currentHref: notePath(note), currentFolder: undefined },
  });
}

interface IsAllowedHostOptions {
  port: number;
}

function isAllowedHost(host: string | undefined, options: IsAllowedHostOptions): boolean {
  if (host === undefined) return false;
  const lower = host.toLowerCase();
  return lower === `127.0.0.1:${options.port}` || lower === `localhost:${options.port}`;
}

function isFolderPath(path: string): boolean {
  return path === "/" || path.startsWith("/folder/");
}

function splitUrl(url: string): { path: string; query: string } {
  const at = url.indexOf("?");
  if (at === -1) return { path: url, query: "" };
  return { path: url.slice(0, at), query: url.slice(at + 1) };
}

function summaryOf(note: Note): NoteSummary {
  return {
    name: note.name,
    href: notePath(note),
    description: note.description,
    tags: note.tags,
    hooks: note.hooks,
  };
}

function placedOf(note: Note): PlacedNote {
  return { ...summaryOf(note), path: note.path };
}

interface HtmlPageOptions {
  title: string;
  body: string;
  tree: NoteFolder;
  current: RenderNoteTreeOptions;
}

function htmlPage(options: HtmlPageOptions): HostResponse {
  const page = pageShell(options.title, {
    body: options.body,
    sidebar: renderNoteTree(options.tree, options.current),
    reload: true,
  });
  return { status: 200, contentType: "text/html; charset=utf-8", body: page };
}

interface PlainOptions {
  text: string;
}

function plain(status: number, options: PlainOptions): HostResponse {
  return { status, contentType: "text/plain; charset=utf-8", body: options.text };
}
