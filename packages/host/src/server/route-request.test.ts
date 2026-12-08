import { describe, expect, test } from "vite-plus/test";
import { routeRequest, type RouteRequestOptions } from "./route-request.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { loadRepo } from "@zambil/core/load-repo";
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
    now: new Date("2026-01-01T00:00:00Z"),
    wording,
    port,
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

  test("a tag query lists only the matching notes, titled Notes", async () => {
    const options = await optionsFor(files);
    const response = routeRequest(get("/?tag=x"), options);
    expect(response.body).toMatch(/href="\/path\/cache%2Frefresh\.md"/);
    expect(response.body).not.toMatch(/<main>[\s\S]*ops%2Fdeploy\.md[\s\S]*<\/main>/);
    expect(response.body).toMatch(/<title>Notes<\/title>/);
  });

  test("a hook query with no match shows No notes", async () => {
    const options = await optionsFor(files);
    const response = routeRequest(get("/?hook=missing"), options);
    expect(response.body).toMatch(/<p>No notes\.<\/p>/);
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
    for (const url of ["/", "/?tag=x", "/folder/cache", "/path/cache%2Frefresh.md"]) {
      expect(routeRequest(get(url), options).body).toMatch(/location\.reload\(\)/);
    }
  });
});
