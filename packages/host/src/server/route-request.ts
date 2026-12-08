import { buildNoteTree, type NoteFolder, type PlacedNote } from "../nav/note-tree.ts";
import { editPath, routeEdit, routeSave } from "./route-edit.ts";
import { filterForm, noteListPage } from "../page/note-list-page.ts";
import { folderPath, notePath, routeFolder, routeNote } from "./route-notes.ts";
import type {
  HostRequest,
  HostResponse,
  NoteSummary,
  ReadNoteFile,
  SaveNoteText,
} from "./host-types.ts";
import { renderNoteTree, type RenderNoteTreeOptions } from "../nav/render-note-tree.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { folderPage } from "../nav/folder-page.ts";
import type { Note } from "@zambil/core/note";
import { notePage } from "../page/note-page.ts";
import { noteView } from "./note-view.ts";
import { pageShell } from "../page/page-shell.ts";
import type { RenderWording } from "@zambil/core/render-wording";

/**
 * The loaded repo, how to read a note file now, the clock, the agent tool's words, the bound port, this
 * run's token (the editor's form carries it), and how to save a note's new text.
 */
export interface RouteRequestOptions {
  repo: ConfigurationRepo;
  read: ReadNoteFile;
  now: Date;
  wording: RenderWording;
  port: number;
  token: string;
  save: SaveNoteText;
}

/**
 * Answers a GET with a page, or plain text for errors, after the Host and method checks; the sidebar
 * lists every note. `/edit/<encoded path>` is the editor (`routeEdit`; 400 or 404 as for a note),
 * titled `Edit NAME`, without live reload, so a change on disk keeps unsaved text.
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
  if (path.startsWith("/edit/")) return editResponse(path, options);
  return noteResponse(path, {
    options,
    tree,
    saved: params.get("saved") === "1" || params.get("saved") === "2",
  });
}

function editResponse(path: string, options: RouteRequestOptions): HostResponse {
  const routed = routeEdit(path, {
    notes: options.repo.notes,
    read: options.read,
    token: options.token,
  });
  if (!routed.ok) return plain(400, { text: "Bad Request" });
  const edited = routed.value;
  if (edited === undefined) return plain(404, { text: "Not Found" });
  return editorResponse(edited.note, { body: edited.body, routing: options });
}

interface EditorResponseOptions {
  body: string;
  routing: RouteRequestOptions;
}

function editorResponse(note: Note, options: EditorResponseOptions): HostResponse {
  const tree = buildNoteTree(options.routing.repo.notes.map(placedOf));
  return htmlPage({
    title: `Edit ${note.name}`,
    body: options.body,
    tree,
    current: { currentHref: notePath(note), currentFolder: undefined },
    reload: false,
  });
}

interface NoteListFilters {
  tag: string;
  hook: string;
}

interface ResponseContext {
  options: RouteRequestOptions;
  tree: NoteFolder;
  saved?: boolean;
}

function noteListResponse(filters: NoteListFilters, context: ResponseContext): HostResponse {
  const { options, tree } = context;
  const body = noteListPage(options.repo.notes.map(summaryOf), filters);
  return htmlPage({
    title: "Notes",
    body,
    tree,
    current: { currentHref: undefined, currentFolder: undefined },
    reload: true,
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
    reload: true,
  });
}

function noteResponse(path: string, context: ResponseContext): HostResponse {
  const { options, tree, saved } = context;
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
    body: notePage(view, { editHref: editPath(note), saved }),
    tree,
    current: { currentHref: notePath(note), currentFolder: undefined },
    reload: true,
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
  reload: boolean;
}

function htmlPage(options: HtmlPageOptions): HostResponse {
  const page = pageShell(options.title, {
    body: options.body,
    sidebar: renderNoteTree(options.tree, options.current),
    reload: options.reload,
  });
  return { status: 200, contentType: "text/html; charset=utf-8", body: page };
}

interface PlainOptions {
  text: string;
}

function plain(status: number, options: PlainOptions): HostResponse {
  return { status, contentType: "text/plain; charset=utf-8", body: options.text };
}

/** A POST: the request and its body, read whole. */
export interface SaveHostRequest extends HostRequest {
  body: string;
}

/**
 * Answers a POST to `/save/<encoded path>`: 303 to the note when saved, the editor again (409 or 422),
 * or a plain error. Host and method checks come first.
 */
export async function routeSaveRequest(
  request: SaveHostRequest,
  options: RouteRequestOptions,
): Promise<HostResponse> {
  if (!isAllowedHost(request.host, { port: options.port })) {
    return plain(403, { text: "Forbidden" });
  }
  const { path } = splitUrl(request.url);
  if (request.method !== "POST" || !path.startsWith("/save/")) {
    return plain(405, { text: "Method Not Allowed" });
  }
  const result = await routeSave(
    { requestPath: path, body: request.body },
    {
      notes: options.repo.notes,
      read: options.read,
      token: options.token,
      save: options.save,
    },
  );
  if (result.kind === "saved") {
    return {
      status: 303,
      contentType: "text/plain; charset=utf-8",
      body: "",
      location: result.location,
    };
  }
  if (result.kind === "page") {
    const page = editorResponse(result.note, { body: result.body, routing: options });
    return { ...page, status: result.status };
  }
  return plain(result.status, { text: errorTexts[result.status] });
}

const errorTexts: Record<400 | 403 | 404, string> = {
  400: "Bad Request",
  403: "Forbidden",
  404: "Not Found",
};
