import { describe, expect, test } from "vite-plus/test";
import { existsSync, readFileSync } from "node:fs";
import type { HostRequest, NoteSummary, ReadNoteFile } from "./host-types.ts";
import { routeRequest, type RouteRequestOptions } from "./route-request.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { join } from "node:path";
import { loadRepo } from "@zambil/core/load-repo";
import { noteListPage } from "../page/note-list-page.ts";
import { notePage } from "../page/note-page.ts";
import { notePath } from "./route-notes.ts";
import { noteView } from "./note-view.ts";
import { pageShell } from "../page/page-shell.ts";
import type { RenderWording } from "@zambil/core/render-wording";
import { writeTestRepo } from "@zambil/core/write-test-repo";

const testPort = 4567;
const testNow = new Date("2026-01-01T00:00:00Z");
const htmlContentType = "text/html; charset=utf-8";

const testWording: RenderWording = {
  openNote: (target) => `Open ${target}.`,
  openExpired: (target) => `${target} has expired.`,
  loadCommand: (target) => `zambil load ${target}`,
};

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
    now: testNow,
    wording: testWording,
    port: testPort,
  };
}

interface GetRequestOptions {
  host?: string | undefined;
}

function getRequest(url: string, options: GetRequestOptions): HostRequest {
  return { method: "GET", url, host: options.host };
}

function escapedPath(notePathText: string): string {
  return `/path/${encodeURIComponent(notePathText)}`;
}

describe("routeRequest host and method checks", () => {
  test("the Host localhost with the bound port is accepted", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": "---\ndescription: Refresh today.\n---\nBody text.\n",
    });
    const repo = loadOrFail(root);
    const response = routeRequest(
      getRequest("/", { host: `localhost:${testPort}` }),
      optionsFor(root, repo),
    );
    expect(response.status).toBe(200);
  });

  test("a Host with the bound port but no other part gets 403", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": "---\ndescription: Refresh today.\n---\nBody text.\n",
    });
    const repo = loadOrFail(root);
    const response = routeRequest(getRequest("/", { host: "localhost" }), optionsFor(root, repo));
    expect(response.status).toBe(403);
  });

  test("a Host of the bound address without a port gets 403", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": "---\ndescription: Refresh today.\n---\nBody text.\n",
    });
    const repo = loadOrFail(root);
    const response = routeRequest(getRequest("/", { host: "127.0.0.1" }), optionsFor(root, repo));
    expect(response.status).toBe(403);
  });

  test("a Host of another loopback address with the bound port gets 403", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": "---\ndescription: Refresh today.\n---\nBody text.\n",
    });
    const repo = loadOrFail(root);
    const response = routeRequest(
      getRequest("/", { host: `127.0.0.2:${testPort}` }),
      optionsFor(root, repo),
    );
    expect(response.status).toBe(403);
  });

  test("a bad Host is refused before the method is checked", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": "---\ndescription: Refresh today.\n---\nBody text.\n",
    });
    const repo = loadOrFail(root);
    const response = routeRequest(
      { method: "POST", url: "/", host: "example.com" },
      optionsFor(root, repo),
    );
    expect(response).toStrictEqual({
      status: 403,
      contentType: "text/plain; charset=utf-8",
      body: "Forbidden",
    });
  });

  test("a method other than GET gets 405 with a text answer", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": "---\ndescription: Refresh today.\n---\nBody text.\n",
    });
    const repo = loadOrFail(root);
    const response = routeRequest(
      { method: "PUT", url: escapedPath("cache/refresh-today.md"), host: `127.0.0.1:${testPort}` },
      optionsFor(root, repo),
    );
    expect(response).toStrictEqual({
      status: 405,
      contentType: "text/plain; charset=utf-8",
      body: "Method Not Allowed",
    });
  });
});

describe("routeRequest listing", () => {
  test("the root path with no query lists every note as a page that reloads", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": "---\ndescription: Refresh today.\ntags: [x]\n---\nBody text.\n",
      "coding/typescript-style.md": "---\ndescription: Style.\nhooks: [prompt]\n---\nStyle body.\n",
    });
    const repo = loadOrFail(root);
    const response = routeRequest(
      getRequest("/", { host: `127.0.0.1:${testPort}` }),
      optionsFor(root, repo),
    );
    const summaries: NoteSummary[] = repo.notes.map((note) => ({
      name: note.name,
      href: notePath(note),
      description: note.description,
      tags: note.tags,
      hooks: note.hooks,
    }));
    const expectedBody = noteListPage(summaries, { tag: undefined, hook: undefined });
    expect(response).toStrictEqual({
      status: 200,
      contentType: htmlContentType,
      body: pageShell("Notes", { body: expectedBody, reload: true }),
    });
  });

  test("the list's hrefs are the note page addresses", async () => {
    const root = await writeTestRepo({
      "notes/a b.md": "---\ndescription: Spaced.\n---\nBody.\n",
    });
    const repo = loadOrFail(root);
    const response = routeRequest(
      getRequest("/", { host: `127.0.0.1:${testPort}` }),
      optionsFor(root, repo),
    );
    expect(response.body).toMatch(/href="\/path\/notes%2Fa%20b\.md"/);
  });
});

describe("routeRequest note page", () => {
  test("a note page is the note's view in a reloading page titled with the note name", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": "---\ndescription: Refresh today.\n---\nBody text.\n",
    });
    const repo = loadOrFail(root);
    const note = repo.notes[0];
    if (note === undefined) throw new Error("no note loaded");
    const view = noteView(note, {
      repo,
      content: "---\ndescription: Refresh today.\n---\nBody text.\n",
      now: testNow,
      wording: testWording,
    });
    const response = routeRequest(
      getRequest(escapedPath("cache/refresh-today.md"), { host: `127.0.0.1:${testPort}` }),
      optionsFor(root, repo),
    );
    expect(response).toStrictEqual({
      status: 200,
      contentType: htmlContentType,
      body: pageShell(note.name, { body: notePage(view), reload: true }),
    });
  });

  test("a query string on a note path does not change which note is shown", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": "---\ndescription: Refresh today.\n---\nBody text.\n",
    });
    const repo = loadOrFail(root);
    const response = routeRequest(
      getRequest(`${escapedPath("cache/refresh-today.md")}?tag=other`, {
        host: `127.0.0.1:${testPort}`,
      }),
      optionsFor(root, repo),
    );
    expect(response.status).toBe(200);
    expect(response.body).toMatch(/Body text/);
  });

  test("a malformed escape gets a 400 text answer", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": "---\ndescription: Refresh today.\n---\nBody text.\n",
    });
    const repo = loadOrFail(root);
    const response = routeRequest(
      getRequest("/path/%E0%A4%A", { host: `127.0.0.1:${testPort}` }),
      optionsFor(root, repo),
    );
    expect(response).toStrictEqual({
      status: 400,
      contentType: "text/plain; charset=utf-8",
      body: "Bad Request",
    });
  });

  test("a missing note gets a 404 text answer", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": "---\ndescription: Refresh today.\n---\nBody text.\n",
    });
    const repo = loadOrFail(root);
    const response = routeRequest(
      getRequest(escapedPath("cache/missing.md"), { host: `127.0.0.1:${testPort}` }),
      optionsFor(root, repo),
    );
    expect(response).toStrictEqual({
      status: 404,
      contentType: "text/plain; charset=utf-8",
      body: "Not Found",
    });
  });
});
