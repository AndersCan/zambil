import { buildNoteTree, type NoteFolder, type PlacedNote } from "../nav/note-tree.ts";
import { noteUsageText, type NoteUsageText, statsBody } from "../usage/route-stats.ts";
import type {
  CreateNoteText,
  HostRequest,
  HostResponse,
  HostUsage,
  NoteSummary,
  ReadNoteFile,
  RenameNoteText,
  SaveNoteText,
  SimulateSession,
} from "./host-types.ts";
import { editPath, routeEdit, routeSave } from "./route-edit.ts";
import {
  folderPath,
  newNotePath,
  notePath,
  renamePath,
  routeFolder,
  routeNote,
} from "./route-notes.ts";
import { renderNoteTree, type RenderNoteTreeOptions } from "../nav/render-note-tree.ts";
import { routeCreate, routeNewPage } from "../create/route-create.ts";
import { routeRename, routeRenamePage } from "../rename/route-rename.ts";
import { backlinksSection } from "../page/backlinks-section.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { filterText } from "../search/search-query.ts";
import { findBacklinks } from "../links/find-backlinks.ts";
import { folderPage } from "../nav/folder-page.ts";
import type { Note } from "@zambil/core/note";
import { notePage } from "../page/note-page.ts";
import { noteView } from "./note-view.ts";
import { pageShell } from "../page/page-shell.ts";
import type { RenderWording } from "@zambil/core/render-wording";
import { routePlayground } from "../playground/route-playground.ts";
import { routeSearch } from "../search/route-search.ts";

/**
 * The loaded repo, how to read a note file now, each note's search text by path (`readSearchBodies` in `search/search-body.ts`),
 * the clock, the agent tool's words, the bound port, this run's token (the editor's form carries it),
 * how to save a note's new text, how to create a note, and how to rename one.
 */
export interface RouteRequestOptions {
  repo: ConfigurationRepo;
  read: ReadNoteFile;
  bodies: ReadonlyMap<string, string>;
  now: Date;
  wording: RenderWording;
  port: number;
  /** True when the host listens beyond loopback (`--host 0.0.0.0`): any Host header is then served. */
  anyHost?: boolean | undefined;
  /** The host part of the printed URL, such as `[::1]`; its Host is served beside `127.0.0.1` and `localhost`. */
  urlHost?: string | undefined;
  token: string;
  save: SaveNoteText;
  create: CreateNoteText;
  rename: RenameNoteText;
  /** The editor bundle served at `/assets/editor.js`; undefined means no bundle: that path is 404 and the editor is a plain textarea. */
  editorScript?: string | undefined;
  /** How the playground replays a session; undefined means no playground: `/playground` is 404. */
  simulate?: SimulateSession | undefined;
  /** The hook lines for a note the user has just saved (`?saved=1`); undefined means no lines are shown. */
  hookHint?: ((note: Note) => string | undefined) | undefined;
  /** The usage log; undefined means no log: `/stats` is 404 and a note page shows no usage. */
  usage?: HostUsage | undefined;
}

/**
 * Answers a GET with a page, or plain text for errors, after the Host and method checks; the sidebar
 * lists every note. `/search` goes to `routeSearch`. A folder path with a `tag` or `hook` is the old
 * filter: 303 to its search. `/edit/<encoded path>` is the editor, without live reload. `/new/` and
 * `/rename/` paths go to `routeFormPage`. A note page lists the notes that link to it (`findBacklinks`).
 */
export function routeRequest(request: HostRequest, options: RouteRequestOptions): HostResponse {
  if (!isAllowedHost(request.host, options)) {
    return plain(403, { text: "Forbidden" });
  }
  if (request.method !== "GET") return plain(405, { text: "Method Not Allowed" });
  const { path, query } = splitUrl(request.url);
  const params = new URLSearchParams(query);
  const tree = buildNoteTree(options.repo.notes.map(placedOf));
  switch (path) {
    case "/search":
      return searchResponse(query, { options, tree });
    case "/stats":
      return statsResponse({ options, tree });
    case editorAssetPath:
      return editorAssetResponse(options);
    default:
      return pathResponse(path, { options, tree, params });
  }
}

interface PathResponseOptions extends ResponseContext {
  params: URLSearchParams;
}

/** A folder, the editor, a form or a note, by the start of the path. */
function pathResponse(path: string, context: PathResponseOptions): HostResponse {
  const { options, tree, params } = context;
  if (isFolderPath(path)) {
    const filter = filterQuery(params);
    if (filter !== "") return redirect(`/search?q=${encodeURIComponent(filter)}`);
    return folderResponse(path, tree);
  }
  if (path.startsWith("/edit/")) return editResponse(path, options);
  if (isFormPath(path)) return routeFormPage(path, options);
  const saved = params.get("saved") === "1" || params.get("saved") === "2";
  const justSaved = params.get("saved") === "1";
  return noteResponse(path, { options, tree, saved, justSaved });
}

/** The search an old `?tag=&hook=` link meant: the tag filter, then the hook filter, each only when set (a lone `#` is no tag). */
function filterQuery(params: URLSearchParams): string {
  const parts: string[] = [];
  const tag = params.get("tag") ?? "";
  const hook = params.get("hook") ?? "";
  const isTagSet = tag !== "" && tag !== "#";
  if (isTagSet) parts.push(filterText("tag", { value: tag }));
  if (hook !== "") parts.push(filterText("hook", { value: hook }));
  return parts.join(" ");
}

function searchResponse(query: string, context: ResponseContext): HostResponse {
  const { options, tree } = context;
  const answer = routeSearch(query, { notes: options.repo.notes, bodies: options.bodies });
  if (answer.kind === "open") return redirect(answer.location);
  const text = new URLSearchParams(query).get("q") ?? "";
  return htmlPage({
    title: answer.title,
    body: answer.body,
    tree,
    current: { currentHref: undefined, currentFolder: undefined },
    reload: true,
    query: text,
  });
}

function redirect(location: string): HostResponse {
  return { status: 303, contentType: "text/plain; charset=utf-8", body: "", location };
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

const editorAssetPath = "/assets/editor.js";

function editorAssetResponse(options: RouteRequestOptions): HostResponse {
  if (options.editorScript === undefined) return plain(404, { text: "Not Found" });
  return { status: 200, contentType: "text/javascript; charset=utf-8", body: options.editorScript };
}

function editorResponse(note: Note, options: EditorResponseOptions): HostResponse {
  const tree = buildNoteTree(options.routing.repo.notes.map(placedOf));
  const script =
    options.routing.editorScript === undefined ? "" : `<script src="${editorAssetPath}"></script>`;
  return htmlPage({
    title: `Edit ${note.name}`,
    body: options.body + script,
    tree,
    current: { currentHref: notePath(note), currentFolder: undefined },
    reload: false,
  });
}

interface ResponseContext {
  options: RouteRequestOptions;
  tree: NoteFolder;
  saved?: boolean;
  /** True only for `?saved=1`, the save's own redirect: the hook hint is asked for then, and not on a reload. */
  justSaved?: boolean;
}

function folderResponse(path: string, tree: NoteFolder): HostResponse {
  const routed = routeFolder(path, { tree });
  if (!routed.ok) return plain(400, { text: "Bad Request" });
  const folder = routed.value;
  if (folder === undefined) return plain(404, { text: "Not Found" });
  const body = folderPage(folder, {
    folderHref: folderPath,
    newNoteHref: newNotePath(folder.path),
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

function statsResponse(context: ResponseContext): HostResponse {
  const { options, tree } = context;
  const { usage } = options;
  if (usage === undefined) return plain(404, { text: "Not Found" });
  return htmlPage({
    title: "Stats",
    body: statsBody({ repo: options.repo, now: options.now, usage }),
    tree,
    current: { currentHref: undefined, currentFolder: undefined },
    reload: true,
  });
}

function noteUsageOf(note: Note, options: RouteRequestOptions): NoteUsageText | undefined {
  const { usage } = options;
  if (usage === undefined) return undefined;
  return noteUsageText(note, { repo: options.repo, now: options.now, usage });
}

function noteResponse(path: string, context: ResponseContext): HostResponse {
  const { options, tree, saved, justSaved } = context;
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
    body: notePage(view, {
      editHref: editPath(note),
      saved,
      hint:
        justSaved === true && options.hookHint !== undefined ? options.hookHint(note) : undefined,
      renameHref: renameHrefOf(note),
      backlinks: backlinksOf(note, options),
      usage: noteUsageOf(note, options),
    }),
    tree,
    current: { currentHref: notePath(note), currentFolder: undefined },
    reload: true,
  });
}

interface IsAllowedHostOptions {
  port: number;
  anyHost?: boolean | undefined;
  urlHost?: string | undefined;
}

/** On loopback only `127.0.0.1:<port>` and `localhost:<port>`, against DNS rebinding; beyond it, any Host. */
function isAllowedHost(host: string | undefined, options: IsAllowedHostOptions): boolean {
  if (host === undefined) return false;
  if (options.anyHost === true) return true;
  const lower = host.toLowerCase();
  const names = ["127.0.0.1", "localhost", options.urlHost];
  return names.some((name) => name !== undefined && lower === `${name}:${options.port}`);
}

/** The "Linked from" section of a note: the notes whose links or embeds point to it. */
function backlinksOf(note: Note, options: RouteRequestOptions): string {
  const linking = findBacklinks(note, { repo: options.repo, read: options.read });
  return backlinksSection(linking.map(summaryOf));
}

/** A skill takes its folder's name, so it has no rename form. */
function renameHrefOf(note: Note): string | undefined {
  return note.kind === "skill" ? undefined : renamePath(note);
}

/** The paths of the new-note and rename forms, which `routeFormPage` and `routeFormPost` answer. */
function isFormPath(path: string): boolean {
  return path.startsWith("/new/") || path.startsWith("/rename/");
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
  query?: string;
}

function htmlPage(options: HtmlPageOptions): HostResponse {
  const page = pageShell(options.title, {
    body: options.body,
    sidebar: renderNoteTree(options.tree, options.current),
    reload: options.reload,
    query: options.query ?? "",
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
 * or a plain error. Host and method checks come first. A POST to a `/new/` or `/rename/` path goes to
 * `routeFormPost`.
 */
export async function routeSaveRequest(
  request: SaveHostRequest,
  options: RouteRequestOptions,
): Promise<HostResponse> {
  if (!isAllowedHost(request.host, options)) {
    return plain(403, { text: "Forbidden" });
  }
  const { path } = splitUrl(request.url);
  const isFormPost = request.method === "POST" && isFormPath(path);
  if (isFormPost) return routeFormPost(request, options);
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
  if (result.kind === "saved") return redirect(result.location);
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

/**
 * Answers a GET of a form page (`/new/...` or `/rename/...`) as 200 HTML in the page shell, with no live reload.
 * A bad path encoding is 400, and an unknown folder or note, or any other path, is 404; the errors are plain text.
 */
export function routeFormPage(path: string, options: RouteRequestOptions): HostResponse {
  const tree = buildNoteTree(options.repo.notes.map(placedOf));
  if (path.startsWith("/new/")) {
    const routed = routeNewPage(path, { tree, token: options.token });
    if (!routed.ok) return plain(400, { text: "Bad Request" });
    const page = routed.value;
    if (page === undefined) return plain(404, { text: "Not Found" });
    return htmlPage({
      title: newNoteTitleOf(page.folder),
      body: page.body,
      tree,
      current: { currentHref: undefined, currentFolder: page.folder.path },
      reload: false,
    });
  }
  if (path.startsWith("/rename/")) {
    const routed = routeRenamePage(path, {
      notes: options.repo.notes,
      read: options.read,
      token: options.token,
    });
    if (!routed.ok) return plain(400, { text: "Bad Request" });
    const page = routed.value;
    if (page === undefined) return plain(404, { text: "Not Found" });
    return htmlPage({
      title: `Rename ${page.note.name}`,
      body: page.body,
      tree,
      current: { currentHref: notePath(page.note), currentFolder: undefined },
      reload: false,
    });
  }
  return plain(404, { text: "Not Found" });
}

/**
 * Answers a POST of a form (`/new/...` creates a note, `/rename/...` renames one): a redirect on success, the
 * form again with its status on a refusal, or a plain error. A foreign Host is 403 and any other method 405.
 */
export async function routeFormPost(
  request: SaveHostRequest,
  options: RouteRequestOptions,
): Promise<HostResponse> {
  if (!isAllowedHost(request.host, options)) {
    return plain(403, { text: "Forbidden" });
  }
  if (request.method !== "POST") return plain(405, { text: "Method Not Allowed" });
  const { path } = splitUrl(request.url);
  const tree = buildNoteTree(options.repo.notes.map(placedOf));
  if (path.startsWith("/new/")) {
    const result = await routeCreate(
      { requestPath: path, body: request.body },
      { tree, token: options.token, create: options.create },
    );
    if (result.kind === "created") return redirect(result.location);
    if (result.kind === "error") return plain(result.status, { text: errorTexts[result.status] });
    return {
      ...htmlPage({
        title: newNoteTitleOf(result.folder),
        body: result.body,
        tree,
        current: { currentHref: undefined, currentFolder: result.folder.path },
        reload: false,
      }),
      status: result.status,
    };
  }
  if (path.startsWith("/rename/")) {
    const result = await routeRename(
      { requestPath: path, body: request.body },
      {
        notes: options.repo.notes,
        read: options.read,
        token: options.token,
        rename: options.rename,
      },
    );
    if (result.kind === "renamed") return redirect(result.location);
    if (result.kind === "error") return plain(result.status, { text: errorTexts[result.status] });
    return {
      ...htmlPage({
        title: `Rename ${result.note.name}`,
        body: result.body,
        tree,
        current: { currentHref: notePath(result.note), currentFolder: undefined },
        reload: false,
      }),
      status: result.status,
    };
  }
  return plain(405, { text: "Method Not Allowed" });
}

/** The title of a folder's new-note page: `New note` for the root, else `New note in <folder path>`. */
function newNoteTitleOf(folder: NoteFolder): string {
  return folder.path === "" ? "New note" : `New note in ${folder.path}`;
}

/**
 * Answers `/playground`: 403 for a foreign Host or a cross-site or same-site fetch, 405 for a non-GET, 404 for any
 * other path or when `options.simulate` is absent, else `routePlayground`'s answer (303 redirect or 200 page).
 * A caller must pass `simulate` to enable the playground.
 */
export function routePlaygroundRequest(
  request: HostRequest,
  options: RouteRequestOptions,
): Promise<HostResponse> {
  if (!isAllowedHost(request.host, options)) {
    return Promise.resolve(plain(403, { text: "Forbidden" }));
  }
  if (request.fetchSite === "cross-site" || request.fetchSite === "same-site") {
    return Promise.resolve(plain(403, { text: "Forbidden" }));
  }
  if (request.method !== "GET") {
    return Promise.resolve(plain(405, { text: "Method Not Allowed" }));
  }
  const { path, query } = splitUrl(request.url);
  const simulate = options.simulate;
  if (path !== "/playground" || simulate === undefined) {
    return Promise.resolve(plain(404, { text: "Not Found" }));
  }
  const tree = buildNoteTree(options.repo.notes.map(placedOf));
  return routePlayground(query, { repo: options.repo, simulate }).then((answer) => {
    if (answer.kind === "redirect") return redirect(answer.location);
    return htmlPage({
      title: answer.title,
      body: answer.body,
      tree,
      current: { currentHref: undefined, currentFolder: undefined },
      reload: true,
      query: "",
    });
  });
}
