import { describe, expect, test } from "vite-plus/test";
import { existsSync, readFileSync, rmSync } from "node:fs";
import type { HostRequest, ReadNoteFile } from "./host-types.ts";
import { left, right } from "@zambil/core/either";
import {
  routeRequest,
  type RouteRequestOptions,
  routeSaveRequest,
  type SaveHostRequest,
} from "./route-request.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { createHash } from "node:crypto";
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
  /<script>new EventSource\("\/events"\)\.onmessage = \(\) => \{ const url = new URL\(location\.href\); if \(url\.searchParams\.get\("saved"\) === "1" && performance\.now\(\) < 5000\) url\.searchParams\.set\("saved", "2"\); else url\.searchParams\.delete\("saved"\); location\.replace\(url\); \};<\/script>/;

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
