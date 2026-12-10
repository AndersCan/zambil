import { buildNoteTree, type NoteFolder } from "../nav/note-tree.ts";
import type { CreatedNote, HostRequest, ReadNoteFile, SaveRefused } from "./host-types.ts";
import { describe, expect, test } from "vite-plus/test";
import { type Either, left, right } from "@zambil/core/either";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { renameStaleMessage, routeRename, routeRenamePage } from "../rename/route-rename.ts";
import { routeCreate, routeNewPage } from "../create/route-create.ts";
import {
  routeFormPage,
  routeFormPost,
  routeRequest,
  type RouteRequestOptions,
  routeSaveRequest,
  type SaveHostRequest,
} from "./route-request.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { createHash } from "node:crypto";
import { formFakes } from "./form-fakes.ts";
import { join } from "node:path";
import { loadRepo } from "@zambil/core/load-repo";
import type { RenderWording } from "@zambil/core/render-wording";
import { writeTestRepo } from "@zambil/core/write-test-repo";

const testPort = 4567;
const validHost = `127.0.0.1:${testPort}`;

const testWording: RenderWording = {
  openNote: (target) => `Open ${target}.`,
  openExpired: (target) => `${target} has expired.`,
  loadCommand: (target) => `zambil load ${target}`,
};

const sampleFiles: Record<string, string> = {
  "cache/refresh-today.md":
    "---\ndescription: Refresh today.\ntags: [x]\nhooks: [session-start]\n---\nBody text.\n",
  "coding/typescript-style.md":
    "---\ndescription: Style.\ntags: [y]\nhooks: [prompt]\n---\nStyle body.\n",
  "a/b/deep.md": "---\ndescription: Deep.\ntags: [x]\nhooks: [prompt]\n---\nDeep body.\n",
  "ab/side.md": "---\ndescription: Side.\n---\nSide body.\n",
};

const plainType = "text/plain; charset=utf-8";
const htmlType = "text/html; charset=utf-8";
const reloadScriptLine =
  /<script>new EventSource\("\/events"\)\.onmessage = \(\) => \{ const url = new URL\(location\.href\); if \(url\.searchParams\.get\("saved"\) === "1" && performance\.now\(\) < 5000\) url\.searchParams\.set\("saved", "2"\); else \{ url\.searchParams\.delete\("saved"\); url\.searchParams\.delete\("hint"\); \} location\.replace\(url\); \};<\/script>/;

function loadOrFail(root: string): ConfigurationRepo {
  const loaded = loadRepo(root);
  if (!loaded.ok) {
    throw new Error(`loadRepo failed: ${loaded.error.message}`);
  }
  return loaded.value;
}

function readFromRoot(root: string): ReadNoteFile {
  return (path) => {
    const absolute = join(root, path);
    return existsSync(absolute) ? readFileSync(absolute, "utf8") : undefined;
  };
}

function optionsFor(root: string, repo: ConfigurationRepo): RouteRequestOptions {
  return {
    repo,
    read: readFromRoot(root),
    bodies: new Map(),
    now: new Date("2026-01-01T00:00:00Z"),
    wording: testWording,
    port: testPort,
    token: "test-token",
    save: () => Promise.resolve(right(undefined)),
    ...formFakes(),
  };
}

async function sampleSetup(): Promise<{ root: string; options: RouteRequestOptions }> {
  const root = await writeTestRepo(sampleFiles);
  return { root, options: optionsFor(root, loadOrFail(root)) };
}

interface GetRequestOptions {
  host?: string | undefined;
}

function getRequest(url: string, options: GetRequestOptions): HostRequest {
  return { method: "GET", url, host: options.host };
}

function escapedPath(notePath: string): string {
  return `/path/${encodeURIComponent(notePath)}`;
}

function mainOf(body: string): string {
  const match = /<main>([\s\S]*?)<\/main>/.exec(body);
  if (match === null) throw new Error("no main element");
  return match[1] ?? "";
}

function sidebarOf(body: string): string {
  const match = /<aside class="sidebar">([\s\S]*?)<\/aside>/.exec(body);
  if (match === null) throw new Error("no sidebar element");
  return match[1] ?? "";
}

describe("routeRequest contract", () => {
  describe("Host check", () => {
    test("a request with no Host header gets 403 Forbidden", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/", { host: undefined }), options);
      expect(response).toStrictEqual({ status: 403, contentType: plainType, body: "Forbidden" });
    });

    test("a Host with another name gets 403", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/", { host: "example.com:4567" }), options);
      expect(response).toStrictEqual({ status: 403, contentType: plainType, body: "Forbidden" });
    });

    test("a Host with a name that only contains localhost gets 403", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/", { host: "xlocalhost:4567" }), options);
      expect(response).toStrictEqual({ status: 403, contentType: plainType, body: "Forbidden" });
    });

    test("a Host with a port other than the bound port gets 403", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/", { host: "127.0.0.1:9999" }), options);
      expect(response).toStrictEqual({ status: 403, contentType: plainType, body: "Forbidden" });
    });

    test("a Host of localhost with another port gets 403", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/", { host: "localhost:4568" }), options);
      expect(response).toStrictEqual({ status: 403, contentType: plainType, body: "Forbidden" });
    });

    test("a Host with no port gets 403, even for 127.0.0.1", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/", { host: "127.0.0.1" }), options);
      expect(response).toStrictEqual({ status: 403, contentType: plainType, body: "Forbidden" });
    });

    test("the Host check comes before the method check", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(
        { method: "POST", url: "/", host: "example.com:4567" },
        options,
      );
      expect(response).toStrictEqual({ status: 403, contentType: plainType, body: "Forbidden" });
    });

    test("the Host localhost with the bound port is accepted, ignoring case", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/", { host: "LOCALHOST:4567" }), options);
      expect({ status: response.status, contentType: response.contentType }).toStrictEqual({
        status: 200,
        contentType: htmlType,
      });
    });

    test("the Host localhost in lower case with the bound port is accepted", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/", { host: "localhost:4567" }), options);
      expect({ status: response.status, contentType: response.contentType }).toStrictEqual({
        status: 200,
        contentType: htmlType,
      });
    });

    test("the Host 127.0.0.1 with the bound port is accepted", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/", { host: validHost }), options);
      expect({ status: response.status, contentType: response.contentType }).toStrictEqual({
        status: 200,
        contentType: htmlType,
      });
    });
  });

  describe("method check", () => {
    test("a POST gets 405 Method Not Allowed", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest({ method: "POST", url: "/", host: validHost }, options);
      expect(response).toStrictEqual({
        status: 405,
        contentType: plainType,
        body: "Method Not Allowed",
      });
    });

    test("a HEAD gets 405 Method Not Allowed", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest({ method: "HEAD", url: "/", host: validHost }, options);
      expect(response).toStrictEqual({
        status: 405,
        contentType: plainType,
        body: "Method Not Allowed",
      });
    });

    test("the method check comes before routing, so a bad escape still gets 405", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(
        { method: "POST", url: "/path/%E0%A4%A", host: validHost },
        options,
      );
      expect(response).toStrictEqual({
        status: 405,
        contentType: plainType,
        body: "Method Not Allowed",
      });
    });
  });

  describe("old tag and hook filters", () => {
    test("the root path with a tag query answers 303 to the search for tag:<tag>", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/?tag=x", { host: validHost }), options);
      expect(response).toStrictEqual({
        status: 303,
        contentType: plainType,
        body: "",
        location: "/search?q=tag%3Ax",
      });
    });

    test("the root path with a hook query answers 303 to the search for hook:<hook>", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(
        getRequest("/?hook=session-start", { host: validHost }),
        options,
      );
      expect(response.location).toBe("/search?q=hook%3Asession-start");
    });

    test("a tag and a hook together become one search, tag first, joined by a space", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(
        getRequest("/?hook=session-start&tag=x", { host: validHost }),
        options,
      );
      expect(response.location).toBe("/search?q=tag%3Ax%20hook%3Asession-start");
    });

    test("a folder path with a tag query answers the same redirect as the root", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(
        getRequest("/folder/cache?tag=x", { host: validHost }),
        options,
      );
      expect(response.location).toBe("/search?q=tag%3Ax");
    });

    test("a tag with a space is quoted, so the search reads it back as one tag", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/?tag=my+tag", { host: validHost }), options);
      expect(response.location).toBe("/search?q=tag%3A%22my%20tag%22");
    });

    test("a folder path that does not decode still redirects a hook query", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(
        getRequest("/folder/%E0%A4%A?hook=session-start", { host: validHost }),
        options,
      );
      expect(response.location).toBe("/search?q=hook%3Asession-start");
    });

    test("empty tag and hook values are not filters: the root gives the folder page", async () => {
      const { options } = await sampleSetup();
      for (const url of ["/?tag=", "/?hook=", "/?tag=&hook="]) {
        const response = routeRequest(getRequest(url, { host: validHost }), options);
        expect(mainOf(response.body)).toMatch(/<nav class="crumbs"/);
      }
    });

    test("a query with neither tag nor hook is not a filter: the root gives the folder page", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/?foo=bar", { host: validHost }), options);
      expect({ status: response.status, contentType: response.contentType }).toStrictEqual({
        status: 200,
        contentType: htmlType,
      });
      expect(mainOf(response.body)).toMatch(/<nav class="crumbs"/);
    });
  });

  describe("search", () => {
    const bodies = new Map([
      ["cache/refresh-today.md", "Body text."],
      ["coding/typescript-style.md", "Style body."],
      ["a/b/deep.md", "Deep body."],
      ["ab/side.md", "Side body."],
    ]);

    test("a foreign Host gets 403 on /search, before anything else", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/search?q=body", { host: "evil.example:4567" }), {
        ...options,
        bodies,
      });
      expect(response).toStrictEqual({ status: 403, contentType: plainType, body: "Forbidden" });
    });

    test("a POST to /search gets 405", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(
        { method: "POST", url: "/search?q=body", host: validHost },
        { ...options, bodies },
      );
      expect(response.status).toBe(405);
    });

    test("a search answers 200 with the results page, titled Search: <text>", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/search?q=style+body", { host: validHost }), {
        ...options,
        bodies,
      });
      expect({ status: response.status, contentType: response.contentType }).toStrictEqual({
        status: 200,
        contentType: htmlType,
      });
      expect(response.body).toMatch(/<title>Search: style body<\/title>/);
      expect(mainOf(response.body)).toMatch(/href="\/path\/coding%2Ftypescript-style\.md"/);
      expect(mainOf(response.body)).not.toMatch(/href="\/path\/ab%2Fside\.md"/);
    });

    test("the search box on the results page carries the searched text, escaped", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/search?q=%3Cb%3E%22", { host: validHost }), {
        ...options,
        bodies,
      });
      expect(response.body).toMatch(
        /<input id="search-box" type="search" name="q" value="&lt;b&gt;&quot;"/,
      );
    });

    test("a search for the exact name of one note answers 303 to that note", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/search?q=Deep", { host: validHost }), {
        ...options,
        bodies,
      });
      expect(response).toStrictEqual({
        status: 303,
        contentType: plainType,
        body: "",
        location: "/path/a%2Fb%2Fdeep.md",
      });
    });

    test("/search with no text answers 200, titled Search", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/search", { host: validHost }), {
        ...options,
        bodies,
      });
      expect(response.status).toBe(200);
      expect(response.body).toMatch(/<title>Search<\/title>/);
    });
  });

  describe("folder pages", () => {
    test("the root path answers 200 with the folder page titled Notes", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/", { host: validHost }), options);
      expect({ status: response.status, contentType: response.contentType }).toStrictEqual({
        status: 200,
        contentType: htmlType,
      });
      expect(response.body).toMatch(/<title>Notes<\/title>/);
      expect(mainOf(response.body)).toMatch(/<span aria-current="page">Notes<\/span>/);
    });

    test("the root page shows a card for each subfolder with its note count", async () => {
      const { options } = await sampleSetup();
      const main = mainOf(routeRequest(getRequest("/", { host: validHost }), options).body);
      expect(main).toMatch(
        /<a class="card" href="\/folder\/cache"><span class="card-name">cache<\/span><span class="card-count">1 note<\/span><\/a>/,
      );
      expect(main).toMatch(
        /<a class="card" href="\/folder\/coding"><span class="card-name">coding<\/span>/,
      );
    });

    test("a folder path answers 200 with the folder page titled with the folder's name", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/folder/cache", { host: validHost }), options);
      expect({ status: response.status, contentType: response.contentType }).toStrictEqual({
        status: 200,
        contentType: htmlType,
      });
      expect(response.body).toMatch(/<title>cache<\/title>/);
      const main = mainOf(response.body);
      expect(main).toMatch(/<span aria-current="page">cache<\/span>/);
      expect(main).toMatch(/href="\/path\/cache%2Frefresh-today\.md"/);
    });

    test("the folder page has no filter form: the search box in the header replaces it", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/folder/cache", { host: validHost }), options);
      expect(mainOf(response.body)).not.toMatch(/<form/);
      expect(response.body).toMatch(/<header><form class="search" role="search"/);
    });

    test("a nested folder shows its parent in the breadcrumb and its subfolder as a card", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/folder/a", { host: validHost }), options);
      const main = mainOf(response.body);
      expect(response.body).toMatch(/<title>a<\/title>/);
      expect(main).toMatch(/<a href="\/">Notes<\/a>/);
      expect(main).toMatch(
        /<a class="card" href="\/folder\/a%2Fb"><span class="card-name">b<\/span><span class="card-count">1 note<\/span><\/a>/,
      );
    });

    test("a folder path with a slash and the same path with an encoded slash give the same page", async () => {
      const { options } = await sampleSetup();
      const slashed = routeRequest(getRequest("/folder/a/b", { host: validHost }), options);
      const encoded = routeRequest(getRequest("/folder/a%2Fb", { host: validHost }), options);
      expect({ status: slashed.status, contentType: slashed.contentType }).toStrictEqual({
        status: 200,
        contentType: htmlType,
      });
      expect(encoded).toStrictEqual(slashed);
      expect(slashed.body).toMatch(/<title>b<\/title>/);
    });

    test("a folder path with nothing after /folder/ gets 404", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/folder/", { host: validHost }), options);
      expect(response).toStrictEqual({ status: 404, contentType: plainType, body: "Not Found" });
    });

    test("a folder path that names no folder gets 404", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/folder/missing", { host: validHost }), options);
      expect(response).toStrictEqual({ status: 404, contentType: plainType, body: "Not Found" });
    });

    test("a folder path that names a note, not a folder, gets 404", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(
        getRequest("/folder/cache%2Frefresh-today.md", { host: validHost }),
        options,
      );
      expect(response).toStrictEqual({ status: 404, contentType: plainType, body: "Not Found" });
    });

    test("a folder path that does not decode gets 400 Bad Request", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/folder/%E0%A4%A", { host: validHost }), options);
      expect(response).toStrictEqual({ status: 400, contentType: plainType, body: "Bad Request" });
    });
  });

  describe("note pages", () => {
    test("a note path answers 200 with the note, titled with the note's name", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(
        getRequest(escapedPath("cache/refresh-today.md"), { host: validHost }),
        options,
      );
      expect({ status: response.status, contentType: response.contentType }).toStrictEqual({
        status: 200,
        contentType: htmlType,
      });
      expect(response.body).toMatch(/<title>refresh-today<\/title>/);
      expect(mainOf(response.body)).toMatch(/Body text/);
    });

    test("a query string on a note path does not change which note is shown", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(
        getRequest(`${escapedPath("cache/refresh-today.md")}?tag=other`, { host: validHost }),
        options,
      );
      expect({ status: response.status, contentType: response.contentType }).toStrictEqual({
        status: 200,
        contentType: htmlType,
      });
      expect(response.body).toMatch(/<title>refresh-today<\/title>/);
      expect(mainOf(response.body)).toMatch(/Body text/);
    });

    test("a note path with characters that must be escaped answers 200 for that note", async () => {
      const notePath = 'notes/q"<&.md';
      const root = await writeTestRepo({
        [notePath]: "---\ndescription: Escaped name.\n---\nEscaped body.\n",
      });
      const response = routeRequest(
        getRequest(escapedPath(notePath), { host: validHost }),
        optionsFor(root, loadOrFail(root)),
      );
      expect(response.status).toBe(200);
      expect(response.body).toMatch(/Escaped body/);
    });

    test("a note path that does not decode gets 400 Bad Request", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/path/%E0%A4%A", { host: validHost }), options);
      expect(response).toStrictEqual({ status: 400, contentType: plainType, body: "Bad Request" });
    });

    test("a path of /path/ with no note gets 404", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/path/", { host: validHost }), options);
      expect(response).toStrictEqual({ status: 404, contentType: plainType, body: "Not Found" });
    });

    test("a path that names no note gets 404", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(
        getRequest(escapedPath("cache/missing.md"), { host: validHost }),
        options,
      );
      expect(response).toStrictEqual({ status: 404, contentType: plainType, body: "Not Found" });
    });

    test("a note whose file was deleted after the repo was loaded gets 404", async () => {
      const { root, options } = await sampleSetup();
      rmSync(join(root, "cache/refresh-today.md"));
      const response = routeRequest(
        getRequest(escapedPath("cache/refresh-today.md"), { host: validHost }),
        options,
      );
      expect(response).toStrictEqual({ status: 404, contentType: plainType, body: "Not Found" });
    });

    test("a request path that is neither the root nor a note or folder path gets 404", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/unknown/page", { host: validHost }), options);
      expect(response).toStrictEqual({ status: 404, contentType: plainType, body: "Not Found" });
    });
  });

  describe("sidebar and reload on every page", () => {
    test("every page reloads itself on a change", async () => {
      const { options } = await sampleSetup();
      for (const url of [
        "/",
        "/search?q=body",
        "/folder/cache",
        "/path/cache%2Frefresh-today.md",
      ]) {
        const response = routeRequest(getRequest(url, { host: validHost }), options);
        expect(response.body).toMatch(reloadScriptLine);
      }
    });

    test("the sidebar lists every note of the repo, even on a search page", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/search?q=x", { host: validHost }), options);
      const sidebar = sidebarOf(response.body);
      expect(sidebar).toMatch(/href="\/path\/coding%2Ftypescript-style\.md"/);
      expect(sidebar).toMatch(/href="\/path\/ab%2Fside\.md"/);
    });

    test("the sidebar's brand link is in the page layout", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/", { host: validHost }), options);
      expect(response.body).toMatch(
        /<aside class="sidebar"><a class="brand" href="\/">zambil<\/a>/,
      );
    });

    test("a note page marks its own link as the current page and opens its folders", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(
        getRequest(escapedPath("cache/refresh-today.md"), { host: validHost }),
        options,
      );
      const sidebar = sidebarOf(response.body);
      expect(sidebar).toMatch(/<a href="\/path\/cache%2Frefresh-today\.md" aria-current="page">/);
      expect(sidebar).toMatch(/<details open><summary>cache<\/summary>/);
      expect(sidebar).toMatch(/<details><summary>coding<\/summary>/);
    });

    test("a note page opens the folders above its note and not a sibling whose name starts the same", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(
        getRequest(escapedPath("a/b/deep.md"), { host: validHost }),
        options,
      );
      const sidebar = sidebarOf(response.body);
      expect(sidebar).toMatch(/<details open><summary>a<\/summary>/);
      expect(sidebar).toMatch(/<details open><summary>b<\/summary>/);
      expect(sidebar).toMatch(/<details><summary>ab<\/summary>/);
    });

    test("a folder page opens its own folder and the folders above it", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/folder/a/b", { host: validHost }), options);
      const sidebar = sidebarOf(response.body);
      expect(sidebar).toMatch(/<details open><summary>a<\/summary>/);
      expect(sidebar).toMatch(/<details open><summary>b<\/summary>/);
      expect(sidebar).toMatch(/<details><summary>ab<\/summary>/);
      expect(sidebar).toMatch(/<details><summary>cache<\/summary>/);
      expect(sidebar).not.toMatch(/aria-current="page"/);
    });

    test("a folder page does not open the folders below it", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/folder/a", { host: validHost }), options);
      const sidebar = sidebarOf(response.body);
      expect(sidebar).toMatch(/<details open><summary>a<\/summary>/);
      expect(sidebar).toMatch(/<details><summary>b<\/summary>/);
    });

    test("the root page opens no folder", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/", { host: validHost }), options);
      const sidebar = sidebarOf(response.body);
      expect(sidebar).not.toMatch(/<details open>/);
      expect(sidebar).not.toMatch(/aria-current="page"/);
    });

    test("a search page opens no folder and marks no note", async () => {
      const { options } = await sampleSetup();
      const response = routeRequest(getRequest("/search?q=x", { host: validHost }), options);
      const sidebar = sidebarOf(response.body);
      expect(sidebar).not.toMatch(/<details open>/);
      expect(sidebar).not.toMatch(/aria-current="page"/);
    });
  });
});

const editUrl = "/edit/cache%2Frefresh-today.md";
const noteUrl = "/path/cache%2Frefresh-today.md";
const saveUrl = "/save/cache%2Frefresh-today.md";
const refreshFile = sampleFiles["cache/refresh-today.md"] ?? "";

function sha256Hex(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function formBody(fields: Record<string, string>): string {
  return new URLSearchParams(fields).toString();
}

interface SaveCall {
  path: string;
  text: string;
  expectedHash: string;
}

interface SaveRecorderOptions {
  calls: SaveCall[];
  answer: "ok" | "stale" | "refused";
}

function recordingSave(options: SaveRecorderOptions): RouteRequestOptions["save"] {
  return (...args: Parameters<RouteRequestOptions["save"]>) => {
    const [note, request] = args;
    options.calls.push({ path: note.path, text: request.text, expectedHash: request.expectedHash });
    if (options.answer === "stale") return Promise.resolve(left({ kind: "stale" }));
    if (options.answer === "refused") {
      return Promise.resolve(left({ kind: "refused", message: "Refused by test." }));
    }
    return Promise.resolve(right(undefined));
  };
}

function saveRequestFor(url: string, fields: Record<string, string>): SaveHostRequest {
  return { method: "POST", url, host: validHost, body: formBody(fields) };
}

describe("routeRequest for the editor page (contract)", () => {
  test("GET /edit/ answers 200 html with the title Edit NAME", async () => {
    const root = await writeTestRepo(sampleFiles);
    const response = routeRequest(
      { method: "GET", url: editUrl, host: validHost },
      optionsFor(root, loadOrFail(root)),
    );
    expect({ status: response.status, contentType: response.contentType }).toStrictEqual({
      status: 200,
      contentType: htmlType,
    });
    expect(response.body).toMatch(/<title>Edit refresh-today<\/title>/);
  });

  test("the editor page has no reload script, and the note page has one", async () => {
    const root = await writeTestRepo(sampleFiles);
    const options = optionsFor(root, loadOrFail(root));
    const editResponse = routeRequest({ method: "GET", url: editUrl, host: validHost }, options);
    const noteResponse = routeRequest({ method: "GET", url: noteUrl, host: validHost }, options);
    expect(editResponse.body).not.toMatch(reloadScriptLine);
    expect(noteResponse.body).toMatch(reloadScriptLine);
  });

  test("an /edit/ path that does not decode gets 400 Bad Request", async () => {
    const root = await writeTestRepo(sampleFiles);
    const response = routeRequest(
      { method: "GET", url: "/edit/%E0%A4%A", host: validHost },
      optionsFor(root, loadOrFail(root)),
    );
    expect(response).toStrictEqual({
      status: 400,
      contentType: plainType,
      body: "Bad Request",
    });
  });

  test("an /edit/ path with no note behind it gets 404 Not Found", async () => {
    const root = await writeTestRepo(sampleFiles);
    const response = routeRequest(
      { method: "GET", url: "/edit/nope.md", host: validHost },
      optionsFor(root, loadOrFail(root)),
    );
    expect(response).toStrictEqual({
      status: 404,
      contentType: plainType,
      body: "Not Found",
    });
  });

  test("an /edit/ path whose file cannot be read gets 404 Not Found", async () => {
    const root = await writeTestRepo(sampleFiles);
    const options = { ...optionsFor(root, loadOrFail(root)), read: () => undefined };
    const response = routeRequest({ method: "GET", url: editUrl, host: validHost }, options);
    expect(response).toStrictEqual({
      status: 404,
      contentType: plainType,
      body: "Not Found",
    });
  });
});

describe("the editor asset and its script tag (contract)", () => {
  const assetUrl = "/assets/editor.js";

  test("GET /assets/editor.js gives 200 text/javascript with the bundle as the body", async () => {
    const root = await writeTestRepo(sampleFiles);
    const response = routeRequest(
      { method: "GET", url: assetUrl, host: validHost },
      { ...optionsFor(root, loadOrFail(root)), editorScript: "x" },
    );
    expect(response).toStrictEqual({
      status: 200,
      contentType: "text/javascript; charset=utf-8",
      body: "x",
    });
  });

  test("GET /assets/editor.js with no bundle gets 404 Not Found", async () => {
    const root = await writeTestRepo(sampleFiles);
    const response = routeRequest(
      { method: "GET", url: assetUrl, host: validHost },
      optionsFor(root, loadOrFail(root)),
    );
    expect(response).toStrictEqual({ status: 404, contentType: plainType, body: "Not Found" });
  });

  test("a foreign Host gets 403 for the asset, before it is served", async () => {
    const root = await writeTestRepo(sampleFiles);
    const response = routeRequest(
      { method: "GET", url: assetUrl, host: "evil.example" },
      { ...optionsFor(root, loadOrFail(root)), editorScript: "x" },
    );
    expect(response).toStrictEqual({ status: 403, contentType: plainType, body: "Forbidden" });
  });

  test("the edit page has the script tag when there is a bundle, and not without one", async () => {
    const root = await writeTestRepo(sampleFiles);
    const withBundle = routeRequest(
      { method: "GET", url: editUrl, host: validHost },
      { ...optionsFor(root, loadOrFail(root)), editorScript: "x" },
    );
    const withoutBundle = routeRequest(
      { method: "GET", url: editUrl, host: validHost },
      optionsFor(root, loadOrFail(root)),
    );
    expect(withBundle.body).toMatch(/<script src="\/assets\/editor\.js"><\/script><\/main>/);
    expect(withoutBundle.body).not.toMatch(/editor\.js/);
    expect(withoutBundle.body).toMatch(/<textarea name="text"/);
  });

  test("the 409 editor page has the script tag too", async () => {
    const root = await writeTestRepo(sampleFiles);
    const response = await routeSaveRequest(
      saveRequestFor(saveUrl, {
        text: "Refreshed.\n",
        hash: "0".repeat(64),
        token: "test-token",
      }),
      { ...optionsFor(root, loadOrFail(root)), editorScript: "x" },
    );
    expect(response.status).toBe(409);
    expect(response.body).toMatch(/<script src="\/assets\/editor\.js"><\/script>/);
  });
});

describe("routeSaveRequest (contract)", () => {
  test("a foreign Host gets 403 Forbidden before the method is checked", async () => {
    const root = await writeTestRepo(sampleFiles);
    const response = await routeSaveRequest(
      { method: "GET", url: saveUrl, host: "evil.example", body: "" },
      optionsFor(root, loadOrFail(root)),
    );
    expect(response).toStrictEqual({ status: 403, contentType: plainType, body: "Forbidden" });
  });

  test("a GET of a /save/ path gets 405 Method Not Allowed", async () => {
    const root = await writeTestRepo(sampleFiles);
    const response = await routeSaveRequest(
      { method: "GET", url: saveUrl, host: validHost, body: "" },
      optionsFor(root, loadOrFail(root)),
    );
    expect(response).toStrictEqual({
      status: 405,
      contentType: plainType,
      body: "Method Not Allowed",
    });
  });

  test("a POST to a path that is not under /save/ gets 405 Method Not Allowed", async () => {
    const root = await writeTestRepo(sampleFiles);
    const response = await routeSaveRequest(
      { method: "POST", url: noteUrl, host: validHost, body: "" },
      optionsFor(root, loadOrFail(root)),
    );
    expect(response).toStrictEqual({
      status: 405,
      contentType: plainType,
      body: "Method Not Allowed",
    });
  });

  test("the query is cut off the path, and a good save gives 303 to the note's location", async () => {
    const root = await writeTestRepo(sampleFiles);
    const calls: SaveCall[] = [];
    const options = {
      ...optionsFor(root, loadOrFail(root)),
      save: recordingSave({ calls, answer: "ok" }),
    };
    const response = await routeSaveRequest(
      saveRequestFor(`${saveUrl}?tag=x`, {
        text: "Refreshed.\n",
        hash: sha256Hex(refreshFile),
        token: "test-token",
      }),
      options,
    );
    expect({ status: response.status, location: response.location }).toStrictEqual({
      status: 303,
      location: `${noteUrl}?saved=1`,
    });
  });

  test("a good save passes the posted text and hash to save", async () => {
    const root = await writeTestRepo(sampleFiles);
    const calls: SaveCall[] = [];
    const options = {
      ...optionsFor(root, loadOrFail(root)),
      save: recordingSave({ calls, answer: "ok" }),
    };
    await routeSaveRequest(
      saveRequestFor(saveUrl, {
        text: "Refreshed.\n",
        hash: sha256Hex(refreshFile),
        token: "test-token",
      }),
      options,
    );
    expect(calls).toStrictEqual([
      {
        path: "cache/refresh-today.md",
        text: "Refreshed.\n",
        expectedHash: sha256Hex(refreshFile),
      },
    ]);
  });

  test("a posted text whose file now has CRLF is saved with CRLF line ends", async () => {
    const crlfFile = "---\r\ndescription: Refresh today.\r\n---\r\nBody text.\r\n";
    const root = await writeTestRepo({ "cache/refresh-today.md": crlfFile });
    const calls: SaveCall[] = [];
    const options = {
      ...optionsFor(root, loadOrFail(root)),
      save: recordingSave({ calls, answer: "ok" }),
    };
    await routeSaveRequest(
      saveRequestFor(saveUrl, {
        text: "Line one\nLine two\n",
        hash: sha256Hex(crlfFile),
        token: "test-token",
      }),
      options,
    );
    expect(calls).toStrictEqual([
      {
        path: "cache/refresh-today.md",
        text: "Line one\r\nLine two\r\n",
        expectedHash: sha256Hex(crlfFile),
      },
    ]);
  });

  test("a hash other than the file's current hash gets 409 with the editor page", async () => {
    const root = await writeTestRepo(sampleFiles);
    const response = await routeSaveRequest(
      saveRequestFor(saveUrl, {
        text: "Refreshed.\n",
        hash: "0".repeat(64),
        token: "test-token",
      }),
      optionsFor(root, loadOrFail(root)),
    );
    expect({ status: response.status, contentType: response.contentType }).toStrictEqual({
      status: 409,
      contentType: htmlType,
    });
    expect(response.body).toMatch(/<title>Edit refresh-today<\/title>/);
  });

  test("save reporting stale gives 409 with the editor page and the stale message", async () => {
    const root = await writeTestRepo(sampleFiles);
    const calls: SaveCall[] = [];
    const options = {
      ...optionsFor(root, loadOrFail(root)),
      save: recordingSave({ calls, answer: "stale" }),
    };
    const response = await routeSaveRequest(
      saveRequestFor(saveUrl, {
        text: "Refreshed.\n",
        hash: sha256Hex(refreshFile),
        token: "test-token",
      }),
      options,
    );
    expect({ status: response.status, contentType: response.contentType }).toStrictEqual({
      status: 409,
      contentType: htmlType,
    });
    expect(response.body).toMatch(/This note changed on disk after you opened it/);
  });

  test("save refusing gives 422 with the editor page showing the message", async () => {
    const root = await writeTestRepo(sampleFiles);
    const calls: SaveCall[] = [];
    const options = {
      ...optionsFor(root, loadOrFail(root)),
      save: recordingSave({ calls, answer: "refused" }),
    };
    const response = await routeSaveRequest(
      saveRequestFor(saveUrl, {
        text: "Refreshed.\n",
        hash: sha256Hex(refreshFile),
        token: "test-token",
      }),
      options,
    );
    expect({ status: response.status, contentType: response.contentType }).toStrictEqual({
      status: 422,
      contentType: htmlType,
    });
    expect(response.body).toMatch(/Refused by test\./);
  });

  test("a body with no hash gets 400 Bad Request", async () => {
    const root = await writeTestRepo(sampleFiles);
    const response = await routeSaveRequest(
      saveRequestFor(saveUrl, { text: "Refreshed.\n", token: "test-token" }),
      optionsFor(root, loadOrFail(root)),
    );
    expect(response).toStrictEqual({ status: 400, contentType: plainType, body: "Bad Request" });
  });

  test("a posted token other than the run's token gets 403 Forbidden", async () => {
    const root = await writeTestRepo(sampleFiles);
    const response = await routeSaveRequest(
      saveRequestFor(saveUrl, {
        text: "Refreshed.\n",
        hash: sha256Hex(refreshFile),
        token: "wrong-token",
      }),
      optionsFor(root, loadOrFail(root)),
    );
    expect(response).toStrictEqual({ status: 403, contentType: plainType, body: "Forbidden" });
  });

  test("an empty run token gets 403 Forbidden even when the posted token is empty", async () => {
    const root = await writeTestRepo(sampleFiles);
    const options = { ...optionsFor(root, loadOrFail(root)), token: "" };
    const response = await routeSaveRequest(
      saveRequestFor(saveUrl, { text: "Refreshed.\n", hash: sha256Hex(refreshFile), token: "" }),
      options,
    );
    expect(response).toStrictEqual({ status: 403, contentType: plainType, body: "Forbidden" });
  });

  test("a /save/ path that does not decode gets 400 Bad Request", async () => {
    const root = await writeTestRepo(sampleFiles);
    const response = await routeSaveRequest(
      saveRequestFor("/save/%E0%A4%A", {
        text: "Refreshed.\n",
        hash: sha256Hex(refreshFile),
        token: "test-token",
      }),
      optionsFor(root, loadOrFail(root)),
    );
    expect(response).toStrictEqual({ status: 400, contentType: plainType, body: "Bad Request" });
  });

  test("a /save/ path with no note behind it gets 404 Not Found", async () => {
    const root = await writeTestRepo(sampleFiles);
    const response = await routeSaveRequest(
      saveRequestFor("/save/nope.md", {
        text: "Refreshed.\n",
        hash: sha256Hex(refreshFile),
        token: "test-token",
      }),
      optionsFor(root, loadOrFail(root)),
    );
    expect(response).toStrictEqual({ status: 404, contentType: plainType, body: "Not Found" });
  });

  test("a note whose file cannot be read now gets 404 Not Found", async () => {
    const root = await writeTestRepo(sampleFiles);
    const options = { ...optionsFor(root, loadOrFail(root)), read: () => undefined };
    const response = await routeSaveRequest(
      saveRequestFor(saveUrl, {
        text: "Refreshed.\n",
        hash: sha256Hex(refreshFile),
        token: "test-token",
      }),
      options,
    );
    expect(response).toStrictEqual({ status: 404, contentType: plainType, body: "Not Found" });
  });
});

const newFolderUrl = "/new/cache";
const renameUrl = "/rename/cache%2Frefresh-today.md";
const trip = { name: "Trip plan", description: "Packing and dates", body: "Pack light" };
const tripWithToken = { ...trip, token: "test-token" };
const staleAnswer: Either<SaveRefused, string> = left({ kind: "stale" });

/** The repo's notes as the folder tree the form routes build from. */
function placedTreeOf(options: RouteRequestOptions): NoteFolder {
  return buildNoteTree(
    options.repo.notes.map((note) => ({
      name: note.name,
      href: `/path/${encodeURIComponent(note.path)}`,
      description: note.description,
      tags: note.tags,
      hooks: note.hooks,
      path: note.path,
    })),
  );
}

/** The body of a form page routing answer; a failed or empty answer is a test failure. */
function bodyOf(routed: Either<string, { body: string } | undefined>): string {
  if (!routed.ok || routed.value === undefined) throw new Error("no form page");
  return routed.value.body;
}

interface ExpectedCreatePageOptions {
  route: RouteRequestOptions;
  answer: Either<string, CreatedNote>;
  requestPath: string;
  fields: Record<string, string>;
}

/** The body routeCreate builds for a create that is refused with `answer`. */
async function expectedCreatePage(options: ExpectedCreatePageOptions): Promise<string> {
  const { route, answer, requestPath, fields } = options;
  const result = await routeCreate(
    { requestPath, body: formBody(fields) },
    {
      tree: placedTreeOf(route),
      token: route.token,
      create: formFakes({ create: answer }).create,
    },
  );
  if (result.kind !== "page") throw new Error(`expected a page, got ${result.kind}`);
  return result.body;
}

interface ExpectedRenamePageOptions {
  route: RouteRequestOptions;
  answer: Either<SaveRefused, string>;
  requestPath: string;
  fields: Record<string, string>;
}

/** The body routeRename builds for a rename that gives `answer` from its fake. */
async function expectedRenamePage(options: ExpectedRenamePageOptions): Promise<string> {
  const { route, answer, requestPath, fields } = options;
  const result = await routeRename(
    { requestPath, body: formBody(fields) },
    {
      notes: route.repo.notes,
      read: route.read,
      token: route.token,
      rename: formFakes({ rename: answer }).rename,
    },
  );
  if (result.kind !== "page") throw new Error(`expected a page, got ${result.kind}`);
  return result.body;
}

/** The text of the error paragraph a form page shows, or `undefined` for none. */
function errorTextOf(body: string): string | undefined {
  return /<p class="error" role="alert">([\s\S]*?)<\/p>/.exec(body)?.[1];
}

describe("routeFormPage (contract)", () => {
  test("GET /new/ answers 200 html titled New note for the root", async () => {
    const { options } = await sampleSetup();
    const response = routeFormPage("/new/", options);
    expect({ status: response.status, contentType: response.contentType }).toStrictEqual({
      status: 200,
      contentType: htmlType,
    });
    expect(response.body).toMatch(/<title>New note<\/title>/);
  });

  test("GET /new/<folder> answers 200 html titled New note in the folder's path", async () => {
    const { options } = await sampleSetup();
    const response = routeFormPage(newFolderUrl, options);
    expect({ status: response.status, contentType: response.contentType }).toStrictEqual({
      status: 200,
      contentType: htmlType,
    });
    expect(response.body).toMatch(/<title>New note in cache<\/title>/);
  });

  test("a nested folder's new-note page is titled with the whole folder path", async () => {
    const { options } = await sampleSetup();
    const response = routeFormPage("/new/a%2Fb", options);
    expect(response.body).toMatch(/<title>New note in a\/b<\/title>/);
  });

  test("the new-note page's main holds the form that routeNewPage builds", async () => {
    const { options } = await sampleSetup();
    const response = routeFormPage(newFolderUrl, options);
    const expected = bodyOf(
      routeNewPage(newFolderUrl, { tree: placedTreeOf(options), token: options.token }),
    );
    expect(mainOf(response.body)).toStrictEqual(expected);
  });

  test("the new-note form of a folder posts to the folder's new-note path and cancels to the folder", async () => {
    const { options } = await sampleSetup();
    const response = routeFormPage(newFolderUrl, options);
    expect(response.body).toMatch(/<h1>New note in cache<\/h1>/);
    expect(response.body).toMatch(
      /<form class="editor new-note" method="post" action="\/new\/cache">/,
    );
    expect(response.body).toMatch(/<a href="\/folder\/cache">Cancel<\/a>/);
  });

  test("the new-note form of the root posts to /new/, cancels to /, and is labelled Notes", async () => {
    const { options } = await sampleSetup();
    const response = routeFormPage("/new/", options);
    expect(response.body).toMatch(/<h1>New note<\/h1>/);
    expect(response.body).toMatch(/<form class="editor new-note" method="post" action="\/new\/">/);
    expect(response.body).toMatch(/<a href="\/">Cancel<\/a>/);
  });

  test("the new-note form starts with empty fields, carries the run's token, and shows no error", async () => {
    const { options } = await sampleSetup();
    const response = routeFormPage(newFolderUrl, options);
    expect(response.body).toMatch(/<input name="name" value="" required>/);
    expect(response.body).toMatch(/<input name="description" value="">/);
    expect(response.body).toMatch(/<input type="hidden" name="token" value="test-token">/);
    expect(response.body).not.toMatch(/class="error"/);
  });

  test("the new-note page has an empty search box", async () => {
    const { options } = await sampleSetup();
    const response = routeFormPage(newFolderUrl, options);
    expect(response.body).toMatch(/<input id="search-box" type="search" name="q" value=""/);
  });

  test("the new-note page has no live reload script", async () => {
    const { options } = await sampleSetup();
    const response = routeFormPage(newFolderUrl, options);
    expect(response.body).not.toMatch(reloadScriptLine);
  });

  test("the new-note page's sidebar opens the folder and the folders above it, and marks no note", async () => {
    const { options } = await sampleSetup();
    const response = routeFormPage("/new/a/b", options);
    const sidebar = sidebarOf(response.body);
    expect(sidebar).toMatch(/<details open><summary>a<\/summary>/);
    expect(sidebar).toMatch(/<details open><summary>b<\/summary>/);
    expect(sidebar).toMatch(/<details><summary>ab<\/summary>/);
    expect(sidebar).not.toMatch(/aria-current="page"/);
  });

  test("the root new-note page opens no folder and marks no note", async () => {
    const { options } = await sampleSetup();
    const response = routeFormPage("/new/", options);
    const sidebar = sidebarOf(response.body);
    expect(sidebar).not.toMatch(/<details open>/);
    expect(sidebar).not.toMatch(/aria-current="page"/);
  });

  test("the new-note page's sidebar lists every note of the repo", async () => {
    const { options } = await sampleSetup();
    const response = routeFormPage(newFolderUrl, options);
    const sidebar = sidebarOf(response.body);
    expect(sidebar).toMatch(/href="\/path\/ab%2Fside\.md"/);
    expect(sidebar).toMatch(/href="\/path\/coding%2Ftypescript-style\.md"/);
  });

  test("a new-note path whose folder does not decode gets 400 Bad Request", async () => {
    const { options } = await sampleSetup();
    const response = routeFormPage("/new/%E0%A4%A", options);
    expect(response).toStrictEqual({ status: 400, contentType: plainType, body: "Bad Request" });
  });

  test("a new-note path with no folder behind it gets 404 Not Found", async () => {
    const { options } = await sampleSetup();
    const response = routeFormPage("/new/nope", options);
    expect(response).toStrictEqual({ status: 404, contentType: plainType, body: "Not Found" });
  });

  test("a new-note path that names a note, not a folder, gets 404 Not Found", async () => {
    const { options } = await sampleSetup();
    const response = routeFormPage(`/new/${encodeURIComponent("cache/refresh-today.md")}`, options);
    expect(response).toStrictEqual({ status: 404, contentType: plainType, body: "Not Found" });
  });

  test("GET /rename/<note> answers 200 html titled Rename with the note's name", async () => {
    const { options } = await sampleSetup();
    const response = routeFormPage(renameUrl, options);
    expect({ status: response.status, contentType: response.contentType }).toStrictEqual({
      status: 200,
      contentType: htmlType,
    });
    expect(response.body).toMatch(/<title>Rename refresh-today<\/title>/);
  });

  test("a rename path that does not decode gets 400 Bad Request", async () => {
    const { options } = await sampleSetup();
    const response = routeFormPage("/rename/%E0%A4%A", options);
    expect(response).toStrictEqual({ status: 400, contentType: plainType, body: "Bad Request" });
  });

  test("a rename path with no note behind it gets 404 Not Found", async () => {
    const { options } = await sampleSetup();
    const response = routeFormPage("/rename/nope.md", options);
    expect(response).toStrictEqual({ status: 404, contentType: plainType, body: "Not Found" });
  });

  test("a rename path whose file cannot be read gets 404 Not Found", async () => {
    const { options } = await sampleSetup();
    const response = routeFormPage(renameUrl, { ...options, read: () => undefined });
    expect(response).toStrictEqual({ status: 404, contentType: plainType, body: "Not Found" });
  });

  test("the rename page's main holds the form that routeRenamePage builds", async () => {
    const { options } = await sampleSetup();
    const response = routeFormPage(renameUrl, options);
    const expected = bodyOf(
      routeRenamePage(renameUrl, {
        notes: options.repo.notes,
        read: options.read,
        token: options.token,
      }),
    );
    expect(mainOf(response.body)).toStrictEqual(expected);
  });

  test("the rename form's name field holds the note's name, and its hash field the file's hash", async () => {
    const { options } = await sampleSetup();
    const response = routeFormPage(renameUrl, options);
    expect(response.body).toMatch(/name="name" value="refresh-today" required/);
    expect(response.body).toMatch(
      new RegExp(`<input type="hidden" name="hash" value="${sha256Hex(refreshFile)}">`),
    );
  });

  test("the rename form posts to the note's rename path and cancels to the note's page", async () => {
    const { options } = await sampleSetup();
    const response = routeFormPage(renameUrl, options);
    expect(response.body).toMatch(
      /<form class="rename" method="post" action="\/rename\/cache%2Frefresh-today\.md">/,
    );
    expect(response.body).toMatch(/<a href="\/path\/cache%2Frefresh-today\.md">Cancel<\/a>/);
  });

  test("the rename page marks its own note as the current page and no other link", async () => {
    const { options } = await sampleSetup();
    const response = routeFormPage(renameUrl, options);
    const sidebar = sidebarOf(response.body);
    expect(sidebar).toMatch(/<a href="\/path\/cache%2Frefresh-today\.md" aria-current="page">/);
    expect(sidebar.match(/aria-current="page"/g)).toHaveLength(1);
  });

  test("the rename page has no live reload script", async () => {
    const { options } = await sampleSetup();
    const response = routeFormPage(renameUrl, options);
    expect(response.body).not.toMatch(reloadScriptLine);
  });

  test("a path that is neither /new/ nor /rename/ gets 404 Not Found", async () => {
    const { options } = await sampleSetup();
    const response = routeFormPage("/other/thing", options);
    expect(response).toStrictEqual({ status: 404, contentType: plainType, body: "Not Found" });
  });
});

describe("routeFormPost (contract)", () => {
  test("a foreign Host gets 403 Forbidden before the method is checked", async () => {
    const { options } = await sampleSetup();
    const response = await routeFormPost(
      { method: "GET", url: newFolderUrl, host: "evil.example", body: "" },
      options,
    );
    expect(response).toStrictEqual({ status: 403, contentType: plainType, body: "Forbidden" });
  });

  test("a GET gets 405 Method Not Allowed", async () => {
    const { options } = await sampleSetup();
    const response = await routeFormPost(
      { method: "GET", url: newFolderUrl, host: validHost, body: "" },
      options,
    );
    expect(response).toStrictEqual({
      status: 405,
      contentType: plainType,
      body: "Method Not Allowed",
    });
  });

  test("a POST to a path that is neither /new/ nor /rename/ gets 405 Method Not Allowed", async () => {
    const { options } = await sampleSetup();
    const response = await routeFormPost(saveRequestFor(saveUrl, tripWithToken), options);
    expect(response).toStrictEqual({
      status: 405,
      contentType: plainType,
      body: "Method Not Allowed",
    });
  });

  test("a create answers 303 to the new note's page, with an empty plain text body", async () => {
    const { options } = await sampleSetup();
    const fakes = formFakes({ create: right({ path: "cache/new-note.md" }) });
    const response = await routeFormPost(saveRequestFor(newFolderUrl, tripWithToken), {
      ...options,
      ...fakes,
    });
    expect(response).toStrictEqual({
      status: 303,
      contentType: plainType,
      body: "",
      location: "/path/cache%2Fnew-note.md",
    });
  });

  test("the query is cut off the path, so a create with a query is the same create", async () => {
    const { options } = await sampleSetup();
    const fakes = formFakes({ create: right({ path: "cache/new-note.md" }) });
    const response = await routeFormPost(saveRequestFor("/new/cache?x=1", tripWithToken), {
      ...options,
      ...fakes,
    });
    expect(response).toStrictEqual({
      status: 303,
      contentType: plainType,
      body: "",
      location: "/path/cache%2Fnew-note.md",
    });
    expect(fakes.creates).toHaveLength(1);
  });

  test("a create passes the folder's path and the posted fields to create", async () => {
    const { options } = await sampleSetup();
    const fakes = formFakes({ create: right({ path: "cache/new-note.md" }) });
    await routeFormPost(saveRequestFor(newFolderUrl, tripWithToken), { ...options, ...fakes });
    expect(fakes.creates).toStrictEqual([
      {
        folder: "cache",
        name: "Trip plan",
        description: "Packing and dates",
        body: "Pack light",
        hooks: [],
      },
    ]);
  });

  test("a create in the root passes the empty folder path", async () => {
    const { options } = await sampleSetup();
    const fakes = formFakes({ create: right({ path: "new-note.md" }) });
    await routeFormPost(saveRequestFor("/new/", tripWithToken), { ...options, ...fakes });
    expect(fakes.creates.map((request) => request.folder)).toStrictEqual([""]);
  });

  test("a create in a nested folder passes the decoded folder path", async () => {
    const { options } = await sampleSetup();
    const fakes = formFakes({ create: right({ path: "a/b/new-note.md" }) });
    await routeFormPost(saveRequestFor("/new/a%2Fb", tripWithToken), { ...options, ...fakes });
    expect(fakes.creates.map((request) => request.folder)).toStrictEqual(["a/b"]);
  });

  test("a create whose form has no token gets 403 Forbidden and creates nothing", async () => {
    const { options } = await sampleSetup();
    const fakes = formFakes({ create: right({ path: "cache/new-note.md" }) });
    const response = await routeFormPost(saveRequestFor(newFolderUrl, trip), {
      ...options,
      ...fakes,
    });
    expect(response).toStrictEqual({ status: 403, contentType: plainType, body: "Forbidden" });
    expect(fakes.creates).toStrictEqual([]);
  });

  test("a create whose form has no name gets 400 Bad Request and creates nothing", async () => {
    const { options } = await sampleSetup();
    const fakes = formFakes({ create: right({ path: "cache/new-note.md" }) });
    const response = await routeFormPost(
      saveRequestFor(newFolderUrl, {
        description: trip.description,
        body: trip.body,
        token: "test-token",
      }),
      { ...options, ...fakes },
    );
    expect(response).toStrictEqual({ status: 400, contentType: plainType, body: "Bad Request" });
    expect(fakes.creates).toStrictEqual([]);
  });

  test("the form is read before the token: a missing name with a wrong token gets 400", async () => {
    const { options } = await sampleSetup();
    const response = await routeFormPost(
      saveRequestFor(newFolderUrl, {
        description: trip.description,
        body: trip.body,
        token: "wrong-token",
      }),
      options,
    );
    expect(response).toStrictEqual({ status: 400, contentType: plainType, body: "Bad Request" });
  });

  test("a posted token other than the run's token gets 403 Forbidden and creates nothing", async () => {
    const { options } = await sampleSetup();
    const fakes = formFakes({ create: right({ path: "cache/new-note.md" }) });
    const response = await routeFormPost(
      saveRequestFor(newFolderUrl, { ...trip, token: "wrong-token" }),
      { ...options, ...fakes },
    );
    expect(response).toStrictEqual({ status: 403, contentType: plainType, body: "Forbidden" });
    expect(fakes.creates).toStrictEqual([]);
  });

  test("an empty run token gets 403 Forbidden even when the posted token is empty", async () => {
    const { options } = await sampleSetup();
    const fakes = formFakes({ create: right({ path: "cache/new-note.md" }) });
    const response = await routeFormPost(saveRequestFor(newFolderUrl, { ...trip, token: "" }), {
      ...options,
      ...fakes,
      token: "",
    });
    expect(response).toStrictEqual({ status: 403, contentType: plainType, body: "Forbidden" });
    expect(fakes.creates).toStrictEqual([]);
  });

  test("the token is checked before the folder path: a bad path with a wrong token gets 403", async () => {
    const { options } = await sampleSetup();
    const response = await routeFormPost(
      saveRequestFor("/new/%E0%A4%A", { ...trip, token: "wrong-token" }),
      options,
    );
    expect(response).toStrictEqual({ status: 403, contentType: plainType, body: "Forbidden" });
  });

  test("a create path that does not decode gets 400 Bad Request", async () => {
    const { options } = await sampleSetup();
    const response = await routeFormPost(saveRequestFor("/new/%E0%A4%A", tripWithToken), options);
    expect(response).toStrictEqual({ status: 400, contentType: plainType, body: "Bad Request" });
  });

  test("a create in a folder that does not exist gets 404 Not Found and creates nothing", async () => {
    const { options } = await sampleSetup();
    const fakes = formFakes({ create: right({ path: "nope/new-note.md" }) });
    const response = await routeFormPost(saveRequestFor("/new/nope", tripWithToken), {
      ...options,
      ...fakes,
    });
    expect(response).toStrictEqual({ status: 404, contentType: plainType, body: "Not Found" });
    expect(fakes.creates).toStrictEqual([]);
  });

  test("a create the fake refuses gives 422 with the form again, holding the fields and the message", async () => {
    const { options } = await sampleSetup();
    const fakes = formFakes({ create: left("Name already used") });
    const response = await routeFormPost(saveRequestFor(newFolderUrl, tripWithToken), {
      ...options,
      ...fakes,
    });
    expect({ status: response.status, contentType: response.contentType }).toStrictEqual({
      status: 422,
      contentType: htmlType,
    });
    expect(mainOf(response.body)).toStrictEqual(
      await expectedCreatePage({
        route: options,
        answer: left("Name already used"),
        requestPath: newFolderUrl,
        fields: tripWithToken,
      }),
    );
    expect(errorTextOf(response.body)).toStrictEqual("Name already used");
    expect(response.body).toMatch(/<input name="name" value="Trip plan" required>/);
  });

  test("the 422 form page is titled with the folder and has no live reload script", async () => {
    const { options } = await sampleSetup();
    const fakes = formFakes({ create: left("Name already used") });
    const response = await routeFormPost(saveRequestFor(newFolderUrl, tripWithToken), {
      ...options,
      ...fakes,
    });
    expect(response.body).toMatch(/<title>New note in cache<\/title>/);
    expect(response.body).not.toMatch(reloadScriptLine);
  });

  test("a rename answers 303 to the note's new page, with saved=1", async () => {
    const { options } = await sampleSetup();
    const fakes = formFakes({ rename: right("cache/fresh-name.md") });
    const response = await routeFormPost(
      saveRequestFor(renameUrl, {
        name: "fresh-name",
        hash: sha256Hex(refreshFile),
        token: "test-token",
      }),
      { ...options, ...fakes },
    );
    expect(response).toStrictEqual({
      status: 303,
      contentType: plainType,
      body: "",
      location: "/path/cache%2Ffresh-name.md?saved=1",
    });
  });

  test("a rename passes the note, the posted new name and the posted hash to rename", async () => {
    const { options } = await sampleSetup();
    const fakes = formFakes({ rename: right("cache/fresh-name.md") });
    await routeFormPost(
      saveRequestFor(renameUrl, {
        name: "fresh-name",
        hash: sha256Hex(refreshFile),
        token: "test-token",
      }),
      { ...options, ...fakes },
    );
    expect(
      fakes.renames.map((call) => ({ path: call.note.path, options: call.options })),
    ).toStrictEqual([
      {
        path: "cache/refresh-today.md",
        options: { newName: "fresh-name", expectedHash: sha256Hex(refreshFile) },
      },
    ]);
  });

  test("a rename whose posted hash is not the file's hash gets 409 with the stale message and renames nothing", async () => {
    const { options } = await sampleSetup();
    const fakes = formFakes({ rename: right("cache/fresh-name.md") });
    const fields = { name: "fresh-name", hash: "0".repeat(64), token: "test-token" };
    const response = await routeFormPost(saveRequestFor(renameUrl, fields), {
      ...options,
      ...fakes,
    });
    expect({ status: response.status, contentType: response.contentType }).toStrictEqual({
      status: 409,
      contentType: htmlType,
    });
    expect(errorTextOf(response.body)).toStrictEqual(renameStaleMessage);
    expect(mainOf(response.body)).toStrictEqual(
      await expectedRenamePage({
        route: options,
        answer: right("unused"),
        requestPath: renameUrl,
        fields,
      }),
    );
    expect(fakes.renames).toStrictEqual([]);
  });

  test("a rename the fake reports stale gives 409 with the stale message", async () => {
    const { options } = await sampleSetup();
    const fields = { name: "fresh-name", hash: sha256Hex(refreshFile), token: "test-token" };
    const response = await routeFormPost(saveRequestFor(renameUrl, fields), {
      ...options,
      ...formFakes({ rename: staleAnswer }),
    });
    expect({ status: response.status, contentType: response.contentType }).toStrictEqual({
      status: 409,
      contentType: htmlType,
    });
    expect(errorTextOf(response.body)).toStrictEqual(renameStaleMessage);
    expect(mainOf(response.body)).toStrictEqual(
      await expectedRenamePage({
        route: options,
        answer: staleAnswer,
        requestPath: renameUrl,
        fields,
      }),
    );
  });

  test("a rename the fake refuses gives 422 with the form again and the refusal's message", async () => {
    const { options } = await sampleSetup();
    const refused: Either<SaveRefused, string> = left({ kind: "refused", message: "Link clash" });
    const fields = { name: "fresh-name", hash: sha256Hex(refreshFile), token: "test-token" };
    const response = await routeFormPost(saveRequestFor(renameUrl, fields), {
      ...options,
      ...formFakes({ rename: refused }),
    });
    expect({ status: response.status, contentType: response.contentType }).toStrictEqual({
      status: 422,
      contentType: htmlType,
    });
    expect(errorTextOf(response.body)).toStrictEqual("Link clash");
    expect(mainOf(response.body)).toStrictEqual(
      await expectedRenamePage({ route: options, answer: refused, requestPath: renameUrl, fields }),
    );
  });

  test("a rename whose file is gone when it is read again after a stale answer gets 404 Not Found", async () => {
    const { options } = await sampleSetup();
    let gone = false;
    const response = await routeFormPost(
      saveRequestFor(renameUrl, {
        name: "fresh-name",
        hash: sha256Hex(refreshFile),
        token: "test-token",
      }),
      {
        ...options,
        read: () => (gone ? undefined : refreshFile),
        rename: () => {
          gone = true;
          return Promise.resolve(staleAnswer);
        },
      },
    );
    expect(response).toStrictEqual({ status: 404, contentType: plainType, body: "Not Found" });
  });

  test("a rename of a note that does not exist gets 404 Not Found and renames nothing", async () => {
    const { options } = await sampleSetup();
    const fakes = formFakes({ rename: right("nope.md") });
    const response = await routeFormPost(
      saveRequestFor("/rename/nope.md", {
        name: "fresh-name",
        hash: sha256Hex(refreshFile),
        token: "test-token",
      }),
      { ...options, ...fakes },
    );
    expect(response).toStrictEqual({ status: 404, contentType: plainType, body: "Not Found" });
    expect(fakes.renames).toStrictEqual([]);
  });

  test("a rename path that does not decode gets 400 Bad Request", async () => {
    const { options } = await sampleSetup();
    const response = await routeFormPost(
      saveRequestFor("/rename/%E0%A4%A", {
        name: "fresh-name",
        hash: sha256Hex(refreshFile),
        token: "test-token",
      }),
      options,
    );
    expect(response).toStrictEqual({ status: 400, contentType: plainType, body: "Bad Request" });
  });

  test("a rename form with no hash gets 400 Bad Request", async () => {
    const { options } = await sampleSetup();
    const response = await routeFormPost(
      saveRequestFor(renameUrl, { name: "fresh-name", token: "test-token" }),
      options,
    );
    expect(response).toStrictEqual({ status: 400, contentType: plainType, body: "Bad Request" });
  });

  test("a rename with a token other than the run's gets 403 Forbidden and renames nothing", async () => {
    const { options } = await sampleSetup();
    const fakes = formFakes({ rename: right("cache/fresh-name.md") });
    const response = await routeFormPost(
      saveRequestFor(renameUrl, {
        name: "fresh-name",
        hash: sha256Hex(refreshFile),
        token: "wrong-token",
      }),
      { ...options, ...fakes },
    );
    expect(response).toStrictEqual({ status: 403, contentType: plainType, body: "Forbidden" });
    expect(fakes.renames).toStrictEqual([]);
  });
});
