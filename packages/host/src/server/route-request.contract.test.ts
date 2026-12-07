import { describe, expect, test } from "vite-plus/test";
import { existsSync, readFileSync, rmSync } from "node:fs";
import type { HostRequest, HostResponse, ReadNoteFile } from "./host-types.ts";
import { routeRequest, type RouteRequestOptions } from "./route-request.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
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
    now: new Date("2026-01-01T00:00:00Z"),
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

function escapedPath(notePath: string): string {
  return `/path/${encodeURIComponent(notePath)}`;
}

describe("routeRequest", () => {
  test("a request with no Host header gets 403", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": "---\ndescription: Refresh today.\n---\nBody text.\n",
    });
    const repo = loadOrFail(root);
    const response: HostResponse = routeRequest(
      getRequest("/", { host: undefined }),
      optionsFor(root, repo),
    );
    expect(response.status).toBe(403);
  });

  test("a Host other than 127.0.0.1 or localhost with the bound port gets 403", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": "---\ndescription: Refresh today.\n---\nBody text.\n",
    });
    const repo = loadOrFail(root);
    const response = routeRequest(
      getRequest("/", { host: "example.com:4567" }),
      optionsFor(root, repo),
    );
    expect(response.status).toBe(403);
  });

  test("a Host with a port other than the bound port gets 403", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": "---\ndescription: Refresh today.\n---\nBody text.\n",
    });
    const repo = loadOrFail(root);
    const response = routeRequest(
      getRequest("/", { host: "127.0.0.1:9999" }),
      optionsFor(root, repo),
    );
    expect(response.status).toBe(403);
  });

  test("the Host localhost with the bound port is accepted, ignoring case", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": "---\ndescription: Refresh today.\n---\nBody text.\n",
    });
    const repo = loadOrFail(root);
    const response = routeRequest(
      getRequest("/", { host: "LOCALHOST:4567" }),
      optionsFor(root, repo),
    );
    expect(response.status).toBe(200);
  });

  test("the Host 127.0.0.1 with the bound port is accepted", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": "---\ndescription: Refresh today.\n---\nBody text.\n",
    });
    const repo = loadOrFail(root);
    const response = routeRequest(getRequest("/", { host: validHost }), optionsFor(root, repo));
    expect(response.status).toBe(200);
  });

  test("a method other than GET gets 405", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": "---\ndescription: Refresh today.\n---\nBody text.\n",
    });
    const repo = loadOrFail(root);
    const response = routeRequest(
      { method: "POST", url: "/", host: validHost },
      optionsFor(root, repo),
    );
    expect(response.status).toBe(405);
  });

  test("the root path answers 200 with an HTML page", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": "---\ndescription: Refresh today.\n---\nBody text.\n",
    });
    const repo = loadOrFail(root);
    const response = routeRequest(getRequest("/", { host: validHost }), optionsFor(root, repo));
    expect(response.status).toBe(200);
    expect(response.contentType).toMatch(/^text\/html/);
  });

  test("the root path with a tag query lists the notes that have that tag", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": "---\ndescription: Refresh today.\ntags: [x]\n---\nBody text.\n",
      "coding/typescript-style.md": "---\ndescription: Style.\ntags: [y]\n---\nStyle body.\n",
    });
    const repo = loadOrFail(root);
    const response = routeRequest(
      getRequest("/?tag=x", { host: validHost }),
      optionsFor(root, repo),
    );
    expect(response.body).toMatch(/refresh-today/);
    expect(response.body).not.toMatch(/typescript-style/);
  });

  test("the root path with a hook query lists the notes that have that hook", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md":
        "---\ndescription: Refresh today.\nhooks: [session-start]\n---\nBody text.\n",
      "coding/typescript-style.md": "---\ndescription: Style.\nhooks: [prompt]\n---\nStyle body.\n",
    });
    const repo = loadOrFail(root);
    const response = routeRequest(
      getRequest("/?hook=session-start", { host: validHost }),
      optionsFor(root, repo),
    );
    expect(response.body).toMatch(/refresh-today/);
    expect(response.body).not.toMatch(/typescript-style/);
  });

  test("a note path answers 200 with the note", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": "---\ndescription: Refresh today.\n---\nBody text.\n",
    });
    const repo = loadOrFail(root);
    const response = routeRequest(
      getRequest(escapedPath("cache/refresh-today.md"), { host: validHost }),
      optionsFor(root, repo),
    );
    expect(response.status).toBe(200);
    expect(response.body).toMatch(/Body text/);
  });

  test("a note path with characters that must be escaped answers 200 for that note", async () => {
    const notePath = 'notes/q"<&.md';
    const root = await writeTestRepo({
      [notePath]: "---\ndescription: Escaped name.\n---\nEscaped body.\n",
    });
    const repo = loadOrFail(root);
    const response = routeRequest(
      getRequest(escapedPath(notePath), { host: validHost }),
      optionsFor(root, repo),
    );
    expect(response.status).toBe(200);
    expect(response.body).toMatch(/Escaped body/);
  });

  test("a note path that does not decode gets 400", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": "---\ndescription: Refresh today.\n---\nBody text.\n",
    });
    const repo = loadOrFail(root);
    const response = routeRequest(
      getRequest("/path/%E0%A4%A", { host: validHost }),
      optionsFor(root, repo),
    );
    expect(response.status).toBe(400);
  });

  test("a path that names no note gets 404", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": "---\ndescription: Refresh today.\n---\nBody text.\n",
    });
    const repo = loadOrFail(root);
    const response = routeRequest(
      getRequest(escapedPath("cache/missing.md"), { host: validHost }),
      optionsFor(root, repo),
    );
    expect(response.status).toBe(404);
  });

  test("a request path that is neither the root nor a note path gets 404", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": "---\ndescription: Refresh today.\n---\nBody text.\n",
    });
    const repo = loadOrFail(root);
    const response = routeRequest(
      getRequest("/unknown/page", { host: validHost }),
      optionsFor(root, repo),
    );
    expect(response.status).toBe(404);
  });

  test("a note whose file was deleted after the repo was loaded gets 404", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": "---\ndescription: Refresh today.\n---\nBody text.\n",
    });
    const repo = loadOrFail(root);
    rmSync(join(root, "cache/refresh-today.md"));
    const response = routeRequest(
      getRequest(escapedPath("cache/refresh-today.md"), { host: validHost }),
      optionsFor(root, repo),
    );
    expect(response.status).toBe(404);
  });
});
