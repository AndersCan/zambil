import { describe, expect, test } from "vite-plus/test";
import { left, right } from "@zambil/core/either";
import {
  routeRequest,
  type RouteRequestOptions,
  routeSaveRequest,
  type SaveHostRequest,
} from "./route-request.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { createHash } from "node:crypto";
import { loadRepo } from "@zambil/core/load-repo";
import type { Note } from "@zambil/core/note";
import type { RenderWording } from "@zambil/core/render-wording";
import { writeTestRepo } from "@zambil/core/write-test-repo";

const port = 4567;
const validHost = `127.0.0.1:${port}`;
const plainType = "text/plain; charset=utf-8";
const htmlType = "text/html; charset=utf-8";
const wording: RenderWording = {
  openNote: (target) => `Open ${target}.`,
  openExpired: (target) => `${target} has expired.`,
  loadCommand: (target) => `zambil load ${target}`,
};
const files: Record<string, string> = {
  "cache/refresh.md":
    "---\ndescription: Refresh.\ntags: [x]\nhooks: [session-start]\n---\nRefresh body.\n",
  "ops/deploy.md": "---\ndescription: Deploy.\ntags: [y]\nhooks: [prompt]\n---\nDeploy body.\n",
};

async function optionsFor(sourceFiles: Record<string, string>): Promise<RouteRequestOptions> {
  const root = await writeTestRepo(sourceFiles);
  const loaded = loadRepo(root);
  if (!loaded.ok) throw new Error(`loadRepo failed: ${loaded.error.message}`);
  const repo: ConfigurationRepo = loaded.value;
  return {
    repo,
    read: (path) => sourceFiles[path],
    bodies: new Map(),
    now: new Date("2026-01-01T00:00:00Z"),
    wording,
    port,
    token: "test-token",
    save: () => Promise.resolve(right(undefined)),
  };
}

interface GetOptions {
  host?: string | undefined;
}

function get(url: string, options: GetOptions = { host: validHost }) {
  return { method: "GET", url, host: options.host };
}

interface StatusOfOptions {
  status: number;
  contentType: string;
}

function statusOf(body: string, options: StatusOfOptions) {
  return { status: options.status, contentType: options.contentType, body };
}

describe("routeRequest", () => {
  test("a missing or wrong Host gets 403 whatever the path", async () => {
    const options = await optionsFor(files);
    expect(routeRequest(get("/", { host: undefined }), options)).toStrictEqual(
      statusOf("Forbidden", { status: 403, contentType: plainType }),
    );
    expect(routeRequest(get("/", { host: "localhost:9" }), options).status).toBe(403);
  });

  test("a Host check failure comes before the method check", async () => {
    const options = await optionsFor(files);
    const response = routeRequest({ method: "POST", url: "/", host: "evil:4567" }, options);
    expect(response.status).toBe(403);
  });

  test("a non-GET method gets 405", async () => {
    const options = await optionsFor(files);
    const response = routeRequest({ method: "PUT", url: "/", host: validHost }, options);
    expect(response).toStrictEqual(
      statusOf("Method Not Allowed", { status: 405, contentType: plainType }),
    );
  });

  test("the root gives the folder page with the subfolder cards", async () => {
    const options = await optionsFor(files);
    const response = routeRequest(get("/"), options);
    expect({ status: response.status, contentType: response.contentType }).toStrictEqual({
      status: 200,
      contentType: htmlType,
    });
    expect(response.body).toMatch(/<a class="card" href="\/folder\/cache">/);
  });

  test("a tag query redirects to the search for that tag", async () => {
    const options = await optionsFor(files);
    const response = routeRequest(get("/?tag=x"), options);
    expect({ status: response.status, location: response.location }).toStrictEqual({
      status: 303,
      location: "/search?q=tag%3Ax",
    });
  });

  test("a lone # is no tag filter, so the old link still shows the folder page", async () => {
    const options = await optionsFor(files);
    const response = routeRequest(get("/?tag=%23"), options);
    expect({
      status: response.status,
      location: response.location,
      hasCrumbs: response.body.includes('<nav class="crumbs"'),
    }).toStrictEqual({ status: 200, location: undefined, hasCrumbs: true });
  });

  test("a search for a word lists the notes whose text has it", async () => {
    const options = await optionsFor(files);
    const bodies = new Map([["ops/deploy.md", "Deploy body."]]);
    const response = routeRequest(get("/search?q=body"), { ...options, bodies });
    expect(response.body).toMatch(/<main>[\s\S]*ops%2Fdeploy\.md[\s\S]*<\/main>/);
  });

  test("a note URL with saved=1 shows the saved notice; without it, none", async () => {
    const options = await optionsFor(files);
    const saved = routeRequest(get("/path/cache%2Frefresh.md?saved=1"), options);
    expect(saved.body).toMatch(/<p class="notice" role="status">Saved\.<\/p>/);
    const reloaded = routeRequest(get("/path/cache%2Frefresh.md?saved=2"), options);
    expect(reloaded.body).toMatch(/<p class="notice" role="status">Saved\.<\/p>/);
    const plain = routeRequest(get("/path/cache%2Frefresh.md"), options);
    expect(plain.body).not.toMatch(/class="notice"/);
  });

  test("an empty tag query is not a filter", async () => {
    const options = await optionsFor(files);
    const response = routeRequest(get("/?tag="), options);
    expect(response.body).toMatch(/<nav class="crumbs"/);
  });

  test("a folder page is titled with the folder name", async () => {
    const options = await optionsFor(files);
    const response = routeRequest(get("/folder/cache"), options);
    expect(response.status).toBe(200);
    expect(response.body).toMatch(/<title>cache<\/title>/);
  });

  test("an empty folder segment and a missing folder both give 404", async () => {
    const options = await optionsFor(files);
    expect(routeRequest(get("/folder/"), options)).toStrictEqual(
      statusOf("Not Found", { status: 404, contentType: plainType }),
    );
    expect(routeRequest(get("/folder/nope"), options).status).toBe(404);
  });

  test("an undecodable folder path gets 400", async () => {
    const options = await optionsFor(files);
    expect(routeRequest(get("/folder/%E0%A4%A"), options)).toStrictEqual(
      statusOf("Bad Request", { status: 400, contentType: plainType }),
    );
  });

  test("a note path gives the note page titled with the note name", async () => {
    const options = await optionsFor(files);
    const response = routeRequest(get("/path/cache%2Frefresh.md"), options);
    expect(response.status).toBe(200);
    expect(response.body).toMatch(/<title>refresh<\/title>/);
    expect(response.body).toMatch(/Refresh body/);
  });

  test("a note whose file is gone gets 404", async () => {
    const options = await optionsFor(files);
    const gone: RouteRequestOptions = { ...options, read: () => undefined };
    expect(routeRequest(get("/path/cache%2Frefresh.md"), gone).status).toBe(404);
  });

  test("an unknown path gets 404 and an undecodable note path gets 400", async () => {
    const options = await optionsFor(files);
    expect({
      unknown: routeRequest(get("/elsewhere"), options).status,
      badEscape: routeRequest(get("/path/%E0%A4%A"), options).status,
    }).toStrictEqual({ unknown: 404, badEscape: 400 });
  });

  test("every page carries the reload script", async () => {
    const options = await optionsFor(files);
    for (const url of ["/", "/search?q=body", "/folder/cache", "/path/cache%2Frefresh.md"]) {
      expect(routeRequest(get(url), options).body).toMatch(/location\.replace\(url\)/);
    }
  });
});

function hashOf(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

interface PostOfOptions {
  fields: Record<string, string>;
  host?: string;
}

function postOf(url: string, options: PostOfOptions): SaveHostRequest {
  return {
    method: "POST",
    url,
    host: options.host ?? validHost,
    body: new URLSearchParams(options.fields).toString(),
  };
}

describe("routeSaveRequest", () => {
  const saveUrl = "/save/cache%2Frefresh.md";
  const refreshText = files["cache/refresh.md"] ?? "";

  test("a good save gives 303 to the note page and calls save once", async () => {
    const calls: string[] = [];
    const base = await optionsFor(files);
    const options = {
      ...base,
      save: (note: Note) => {
        calls.push(note.path);
        return Promise.resolve(right(undefined));
      },
    };
    const answer = await routeSaveRequest(
      postOf(saveUrl, {
        fields: { text: "New.\n", hash: hashOf(refreshText), token: "test-token" },
      }),
      options,
    );
    expect({ status: answer.status, location: answer.location, calls }).toStrictEqual({
      status: 303,
      location: "/path/cache%2Frefresh.md?saved=1",
      calls: ["cache/refresh.md"],
    });
  });

  test("a stale save gives 409 with the editor page", async () => {
    const base = await optionsFor(files);
    const options = {
      ...base,
      save: () => Promise.resolve(left({ kind: "stale" as const })),
    };
    const answer = await routeSaveRequest(
      postOf(saveUrl, {
        fields: { text: "New.\n", hash: hashOf(refreshText), token: "test-token" },
      }),
      options,
    );
    expect({ status: answer.status, contentType: answer.contentType }).toStrictEqual({
      status: 409,
      contentType: htmlType,
    });
    expect(answer.body).toMatch(/<title>Edit refresh<\/title>/);
  });

  test("a wrong token gets 403 Forbidden", async () => {
    const options = await optionsFor(files);
    const answer = await routeSaveRequest(
      postOf(saveUrl, { fields: { text: "x", hash: hashOf(refreshText), token: "nope" } }),
      options,
    );
    expect(answer).toStrictEqual({ status: 403, contentType: plainType, body: "Forbidden" });
  });

  test("a foreign Host gets 403 before the method is checked", async () => {
    const options = await optionsFor(files);
    const answer = await routeSaveRequest(
      { method: "GET", url: saveUrl, host: "evil.example", body: "" },
      options,
    );
    expect(answer).toStrictEqual({ status: 403, contentType: plainType, body: "Forbidden" });
  });

  test("a GET, or a POST outside /save/, gets 405", async () => {
    const options = await optionsFor(files);
    const getAnswer = await routeSaveRequest(
      { method: "GET", url: saveUrl, host: validHost, body: "" },
      options,
    );
    const postAnswer = await routeSaveRequest(
      postOf("/path/cache%2Frefresh.md", { fields: {} }),
      options,
    );
    expect({ get: getAnswer.status, other: postAnswer.status }).toStrictEqual({
      get: 405,
      other: 405,
    });
  });

  test("a save path with no note behind it gets 404 Not Found", async () => {
    const options = await optionsFor(files);
    const answer = await routeSaveRequest(
      postOf("/save/nope.md", { fields: { text: "x", hash: "0", token: "test-token" } }),
      options,
    );
    expect(answer).toStrictEqual({ status: 404, contentType: plainType, body: "Not Found" });
  });
});
