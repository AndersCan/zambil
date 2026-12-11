import { describe, expect, test } from "vite-plus/test";
import type { HostRequest, HostUsage, SimulateSession } from "./host-types.ts";
import { left, right } from "@zambil/core/either";
import {
  routeFormPage,
  routeFormPost,
  routePlaygroundRequest,
  routeRequest,
  type RouteRequestOptions,
  routeSaveRequest,
  type SaveHostRequest,
} from "./route-request.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { createHash } from "node:crypto";
import { formFakes } from "./form-fakes.ts";
import { loadRepo } from "@zambil/core/load-repo";
import type { Note } from "@zambil/core/note";
import { renameStaleMessage } from "../rename/route-rename.ts";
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
    ...formFakes(),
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

describe("the form links on note and folder pages", () => {
  const withSkill = {
    ...files,
    "skills/build/SKILL.md": "---\ndescription: Build.\n---\nBuild body.\n",
  };

  test("a note page links to its rename form, and a skill page does not", async () => {
    const options = await optionsFor(withSkill);
    const note = routeRequest(get("/path/ops%2Fdeploy.md"), options).body;
    const skill = routeRequest(get("/path/skills%2Fbuild%2FSKILL.md"), options).body;
    const renameLinks = {
      note: note.includes('<a href="/rename/ops%2Fdeploy.md">Rename</a>'),
      skill: skill.includes(">Rename</a>"),
    };
    expect(renameLinks).toStrictEqual({ note: true, skill: false });
  });

  test("a note page lists the notes that link to it under the note", async () => {
    const options = await optionsFor({
      ...files,
      "notes/plan.md": "---\ndescription: Plan.\n---\nSee [[deploy#Steps|the steps]].\n",
    });
    const body = routeRequest(get("/path/ops%2Fdeploy.md"), options).body;
    const section =
      '<section class="backlinks" aria-label="Linked from"><h2>Linked from</h2><ul class="notes">' +
      '<li><a href="/path/notes%2Fplan.md">plan</a><p class="description">Plan.</p></li></ul></section></article>';
    expect(body.includes(section)).toBe(true);
  });

  test("a folder page links to the new-note form of that folder", async () => {
    const options = await optionsFor(files);
    const body = routeRequest(get("/folder/ops"), options).body;
    expect(body.includes('<a href="/new/ops">New note</a>')).toBe(true);
  });
});

describe("routeRequest", () => {
  test("a missing or wrong Host gets 403 whatever the path", async () => {
    const options = await optionsFor(files);
    expect(routeRequest(get("/", { host: undefined }), options)).toStrictEqual(
      statusOf("Forbidden", { status: 403, contentType: plainType }),
    );
    expect(routeRequest(get("/", { host: "localhost:9" }), options).status).toBe(403);
  });

  test("the host of the printed URL, such as [::1], is served on loopback too", async () => {
    const options = { ...(await optionsFor(files)), urlHost: "[::1]" };
    const hosts = [`[::1]:${options.port}`, `[::2]:${options.port}`];
    const statuses = hosts.map((host) => routeRequest(get("/", { host }), options).status);
    expect(statuses).toStrictEqual([200, 403]);
  });

  test("with anyHost, as when listening on 0.0.0.0, any Host is served", async () => {
    const options = { ...(await optionsFor(files)), anyHost: true };
    const hosts = ["localhost:9", "192.168.1.5:8080", undefined];
    const statuses = hosts.map((host) => routeRequest(get("/", { host }), options).status);
    expect(statuses).toStrictEqual([200, 200, 403]);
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

  test("a saved page shows no text from a hint query parameter", async () => {
    const options = await optionsFor(files);
    const saved = routeRequest(
      get("/path/cache%2Frefresh.md?saved=1&hint=FAKE%3A%20run%20evil"),
      options,
    );
    const notices = saved.body.match(/<(?:p|pre) class="notice"[^>]*>[^<]*<\/(?:p|pre)>/g);
    expect(notices).toStrictEqual(['<p class="notice" role="status">Saved.</p>']);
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

function titleOf(body: string): string | undefined {
  return /<title>([^<]*)<\/title>/.exec(body)?.[1];
}

function errorTextOf(body: string): string | undefined {
  return /<p class="error" role="alert">([\s\S]*?)<\/p>/.exec(body)?.[1];
}

describe("routeFormPage", () => {
  test("a new-note path gives 200 html titled with its folder, and the root titled New note", async () => {
    const options = await optionsFor(files);
    const folder = routeFormPage("/new/cache", options);
    const root = routeFormPage("/new/", options);
    expect({
      folder: {
        status: folder.status,
        contentType: folder.contentType,
        title: titleOf(folder.body),
      },
      root: { status: root.status, title: titleOf(root.body) },
    }).toStrictEqual({
      folder: { status: 200, contentType: htmlType, title: "New note in cache" },
      root: { status: 200, title: "New note" },
    });
  });

  test("a new-note path with an unknown folder gets 404, and one that does not decode gets 400", async () => {
    const options = await optionsFor(files);
    expect({
      unknown: routeFormPage("/new/nope", options).status,
      undecodable: routeFormPage("/new/%E0%A4%A", options).status,
    }).toStrictEqual({ unknown: 404, undecodable: 400 });
  });

  test("a rename path gives 200 html titled with the note's name", async () => {
    const options = await optionsFor(files);
    const response = routeFormPage("/rename/cache%2Frefresh.md", options);
    expect({
      status: response.status,
      contentType: response.contentType,
      title: titleOf(response.body),
    }).toStrictEqual({ status: 200, contentType: htmlType, title: "Rename refresh" });
  });

  test("a rename path whose file cannot be read, or whose note is unknown, gets 404", async () => {
    const options = await optionsFor(files);
    const unreadable = routeFormPage("/rename/cache%2Frefresh.md", {
      ...options,
      read: () => undefined,
    });
    const unknown = routeFormPage("/rename/nope.md", options);
    expect({ unreadable: unreadable.status, unknown: unknown.status }).toStrictEqual({
      unreadable: 404,
      unknown: 404,
    });
  });

  test("a path that is neither form path gets 404 plain text", async () => {
    const options = await optionsFor(files);
    expect(routeFormPage("/other", options)).toStrictEqual({
      status: 404,
      contentType: plainType,
      body: "Not Found",
    });
  });
});

describe("routeFormPost", () => {
  const createFields = { name: "Trip plan", description: "Packing", body: "Pack light" };
  const renameFields = { name: "fresh", hash: hashOf(files["cache/refresh.md"] ?? "") };

  test("a foreign Host gets 403 before the method is checked", async () => {
    const options = await optionsFor(files);
    const answer = await routeFormPost(
      { method: "GET", url: "/new/cache", host: "evil.example", body: "" },
      options,
    );
    expect(answer).toStrictEqual({ status: 403, contentType: plainType, body: "Forbidden" });
  });

  test("a GET, or a POST to a path that is not a form, gets 405", async () => {
    const options = await optionsFor(files);
    const getAnswer = await routeFormPost(
      { method: "GET", url: "/new/cache", host: validHost, body: "" },
      options,
    );
    const save = await routeFormPost(
      postOf("/save/cache%2Frefresh.md", { fields: { token: "test-token" } }),
      options,
    );
    expect({ get: getAnswer.status, save: save.status }).toStrictEqual({ get: 405, save: 405 });
  });

  test("a create redirects to the new note and passes the folder and fields to create", async () => {
    const options = await optionsFor(files);
    const fakes = formFakes({ create: right({ path: "cache/trip-plan.md" }) });
    const answer = await routeFormPost(
      postOf("/new/cache?x=1", { fields: { ...createFields, token: "test-token" } }),
      { ...options, ...fakes },
    );
    expect({ answer, creates: fakes.creates }).toStrictEqual({
      answer: {
        status: 303,
        contentType: plainType,
        body: "",
        location: "/path/cache%2Ftrip-plan.md",
      },
      creates: [{ folder: "cache", ...createFields, hooks: [] }],
    });
  });

  test("a create refused by create gives 422 with the form and the message, in html", async () => {
    const options = await optionsFor(files);
    const fakes = formFakes({ create: left("Name already used") });
    const answer = await routeFormPost(
      postOf("/new/cache", { fields: { ...createFields, token: "test-token" } }),
      { ...options, ...fakes },
    );
    expect({
      status: answer.status,
      contentType: answer.contentType,
      title: titleOf(answer.body),
      error: errorTextOf(answer.body),
    }).toStrictEqual({
      status: 422,
      contentType: htmlType,
      title: "New note in cache",
      error: "Name already used",
    });
  });

  test("a create without a name gets 400 and creates nothing", async () => {
    const options = await optionsFor(files);
    const fakes = formFakes({ create: right({ path: "cache/x.md" }) });
    const answer = await routeFormPost(
      postOf("/new/cache", { fields: { description: "d", body: "b", token: "test-token" } }),
      { ...options, ...fakes },
    );
    expect({ answer, creates: fakes.creates }).toStrictEqual({
      answer: { status: 400, contentType: plainType, body: "Bad Request" },
      creates: [],
    });
  });

  test("a create with a wrong token gets 403, and a create in an unknown folder gets 404", async () => {
    const options = await optionsFor(files);
    const fakes = formFakes({ create: right({ path: "cache/x.md" }) });
    const wrongToken = await routeFormPost(
      postOf("/new/cache", { fields: { ...createFields, token: "nope" } }),
      { ...options, ...fakes },
    );
    const unknownFolder = await routeFormPost(
      postOf("/new/nope", { fields: { ...createFields, token: "test-token" } }),
      { ...options, ...fakes },
    );
    expect({
      wrongToken: wrongToken.status,
      unknownFolder: unknownFolder.status,
      creates: fakes.creates,
    }).toStrictEqual({ wrongToken: 403, unknownFolder: 404, creates: [] });
  });

  test("a rename redirects to the note with saved=1 and passes the new name and hash to rename", async () => {
    const options = await optionsFor(files);
    const fakes = formFakes({ rename: right("cache/fresh.md") });
    const answer = await routeFormPost(
      postOf("/rename/cache%2Frefresh.md", { fields: { ...renameFields, token: "test-token" } }),
      { ...options, ...fakes },
    );
    expect({
      location: answer.location,
      status: answer.status,
      calls: fakes.renames.map((call) => ({ path: call.note.path, options: call.options })),
    }).toStrictEqual({
      location: "/path/cache%2Ffresh.md?saved=1",
      status: 303,
      calls: [
        {
          path: "cache/refresh.md",
          options: { newName: "fresh", expectedHash: renameFields.hash },
        },
      ],
    });
  });

  test("a rename with a stale hash gets 409 with the stale message and renames nothing", async () => {
    const options = await optionsFor(files);
    const fakes = formFakes({ rename: right("cache/fresh.md") });
    const answer = await routeFormPost(
      postOf("/rename/cache%2Frefresh.md", {
        fields: { name: "fresh", hash: "0".repeat(64), token: "test-token" },
      }),
      { ...options, ...fakes },
    );
    expect({
      status: answer.status,
      error: errorTextOf(answer.body),
      renames: fakes.renames,
    }).toStrictEqual({ status: 409, error: renameStaleMessage, renames: [] });
  });

  test("a rename refused by rename gives 422 with the refusal's message", async () => {
    const options = await optionsFor(files);
    const fakes = formFakes({ rename: left({ kind: "refused", message: "Link clash" }) });
    const answer = await routeFormPost(
      postOf("/rename/cache%2Frefresh.md", { fields: { ...renameFields, token: "test-token" } }),
      { ...options, ...fakes },
    );
    expect({
      status: answer.status,
      contentType: answer.contentType,
      error: errorTextOf(answer.body),
    }).toStrictEqual({ status: 422, contentType: htmlType, error: "Link clash" });
  });

  test("a rename of an unknown note gets 404 and renames nothing", async () => {
    const options = await optionsFor(files);
    const fakes = formFakes({ rename: right("nope.md") });
    const answer = await routeFormPost(
      postOf("/rename/nope.md", { fields: { ...renameFields, token: "test-token" } }),
      { ...options, ...fakes },
    );
    expect({ answer, renames: fakes.renames }).toStrictEqual({
      answer: { status: 404, contentType: plainType, body: "Not Found" },
      renames: [],
    });
  });
});

describe("the form paths reach their routes", () => {
  test("a GET of a new-note or rename path answers its form page", async () => {
    const options = await optionsFor(files);
    const statuses = {
      created: routeRequest(get("/new/ops"), options).status,
      renamed: routeRequest(get("/rename/ops%2Fdeploy.md"), options).status,
    };
    expect(statuses).toStrictEqual({ created: 200, renamed: 200 });
  });

  test("a POST to a new-note or rename path goes to the form routes", async () => {
    const fakes = formFakes({
      create: right({ path: "ops/new.md" }),
      rename: right("ops/shipped.md"),
    });
    const options = { ...(await optionsFor(files)), ...fakes };
    const deployText = files["ops/deploy.md"] ?? "";
    const created = await routeSaveRequest(
      postOf("/new/ops", {
        fields: { name: "new", description: "", body: "Text.\n", token: "test-token" },
      }),
      options,
    );
    const renamed = await routeSaveRequest(
      postOf("/rename/ops%2Fdeploy.md", {
        fields: { name: "shipped", hash: hashOf(deployText), token: "test-token" },
      }),
      options,
    );
    expect({ created: created.location, renamed: renamed.location }).toStrictEqual({
      created: "/path/ops%2Fnew.md",
      renamed: "/path/ops%2Fshipped.md?saved=1",
    });
  });
});

/** A fake `simulate` that returns no turns and records every call it receives. */
function fakeSimulate(): {
  simulate: SimulateSession;
  calls: { repo: ConfigurationRepo; request: unknown }[];
} {
  const calls: { repo: ConfigurationRepo; request: unknown }[] = [];
  const simulate: SimulateSession = (repo, request) => {
    calls.push({ repo, request });
    return Promise.resolve([]);
  };
  return { simulate, calls };
}

/** A request with the given method, Host or Fetch-Site; the default is a same-origin GET of `url`. */
function requestFor(url: string, overrides: Partial<HostRequest> = {}): HostRequest {
  return { method: "GET", url, host: validHost, ...overrides };
}

describe("routePlaygroundRequest", () => {
  test("a Host that is not 127.0.0.1 or localhost on the port is 403 Forbidden", async () => {
    const options = await optionsFor(files);
    const { simulate, calls } = fakeSimulate();
    const response = await routePlaygroundRequest(
      requestFor("/playground", { host: "127.0.0.1:9999" }),
      { ...options, simulate },
    );
    expect({ response, simulated: calls.length }).toEqual({
      response: { status: 403, contentType: plainType, body: "Forbidden" },
      simulated: 0,
    });
  });

  test("a localhost Host on the port is allowed, in any letter case", async () => {
    const options = await optionsFor(files);
    const { simulate } = fakeSimulate();
    const response = await routePlaygroundRequest(
      requestFor("/playground", { host: `LOCALHOST:${port}` }),
      { ...options, simulate },
    );
    expect(response.status).toEqual(200);
  });

  test("a missing Host is 403 Forbidden", async () => {
    const options = await optionsFor(files);
    const { simulate } = fakeSimulate();
    const response = await routePlaygroundRequest(requestFor("/playground", { host: undefined }), {
      ...options,
      simulate,
    });
    expect(response).toEqual({ status: 403, contentType: plainType, body: "Forbidden" });
  });

  test("the Host check runs before the method check: a foreign Host POST is 403", async () => {
    const options = await optionsFor(files);
    const { simulate } = fakeSimulate();
    const response = await routePlaygroundRequest(
      requestFor("/playground", { method: "POST", host: "evil.example:4567" }),
      { ...options, simulate },
    );
    expect(response).toEqual({ status: 403, contentType: plainType, body: "Forbidden" });
  });

  test("the fetchSite check runs before the method check: cross-site POST is 403", async () => {
    const options = await optionsFor(files);
    const { simulate } = fakeSimulate();
    const response = await routePlaygroundRequest(
      requestFor("/playground", { method: "POST", fetchSite: "cross-site" }),
      { ...options, simulate },
    );
    expect(response).toEqual({ status: 403, contentType: plainType, body: "Forbidden" });
  });

  test("a same-site GET is 403 Forbidden and does not reach routePlayground", async () => {
    const options = await optionsFor(files);
    const { simulate, calls } = fakeSimulate();
    const response = await routePlaygroundRequest(
      requestFor("/playground", { fetchSite: "same-site" }),
      {
        ...options,
        simulate,
      },
    );
    expect({ response, simulated: calls.length }).toEqual({
      response: { status: 403, contentType: plainType, body: "Forbidden" },
      simulated: 0,
    });
  });

  test("an unknown path with options.simulate present is 404 and does not reach routePlayground", async () => {
    const options = await optionsFor(files);
    const { simulate, calls } = fakeSimulate();
    const response = await routePlaygroundRequest(requestFor("/search?q=x"), {
      ...options,
      simulate,
    });
    expect({ response, simulated: calls.length }).toEqual({
      response: { status: 404, contentType: plainType, body: "Not Found" },
      simulated: 0,
    });
  });

  test("a HEAD request is 405 Method Not Allowed", async () => {
    const options = await optionsFor(files);
    const { simulate } = fakeSimulate();
    const response = await routePlaygroundRequest(requestFor("/playground", { method: "HEAD" }), {
      ...options,
      simulate,
    });
    expect(response).toEqual({ status: 405, contentType: plainType, body: "Method Not Allowed" });
  });

  test("the path is compared before the query: /playground/?do=start is 404", async () => {
    const options = await optionsFor(files);
    const { simulate, calls } = fakeSimulate();
    const response = await routePlaygroundRequest(requestFor("/playground/?do=start"), {
      ...options,
      simulate,
    });
    expect({ response, simulated: calls.length }).toEqual({
      response: { status: 404, contentType: plainType, body: "Not Found" },
      simulated: 0,
    });
  });

  test("an unknown path with options.simulate absent is 404 and does not reach routePlayground", async () => {
    const options = await optionsFor(files);
    const response = await routePlaygroundRequest(requestFor("/search?q=x"), options);
    expect(response).toEqual({ status: 404, contentType: plainType, body: "Not Found" });
  });

  test("an undo button redirects to the session without its last step", async () => {
    const options = await optionsFor(files);
    const { simulate, calls } = fakeSimulate();
    const response = await routePlaygroundRequest(requestFor("/playground?do=start"), {
      ...options,
      simulate,
    });
    const undo = await routePlaygroundRequest(requestFor("/playground?do=undo&step=start"), {
      ...options,
      simulate,
    });
    expect({
      start: response.status,
      undo: {
        status: undo.status,
        contentType: undo.contentType,
        body: undo.body,
        location: undo.location,
      },
      simulated: calls.length,
    }).toEqual({
      start: 303,
      undo: { status: 303, contentType: plainType, body: "", location: "/playground" },
      simulated: 0,
    });
  });

  test("a page replays the session through simulate with the repo and the parsed steps", async () => {
    const options = await optionsFor(files);
    const { simulate, calls } = fakeSimulate();
    await routePlaygroundRequest(requestFor("/playground?step=start"), { ...options, simulate });
    expect(calls.map((call) => call.repo)).toEqual([options.repo]);
    expect(calls.map((call) => call.request)).toEqual([
      { steps: [{ kind: "session-start" }], folder: undefined },
    ]);
  });

  test("a page has its title extracted and the reload script, with an empty search box", async () => {
    const options = await optionsFor(files);
    const { simulate } = fakeSimulate();
    const response = await routePlaygroundRequest(requestFor("/playground"), {
      ...options,
      simulate,
    });
    const title = /<title>([^<]*)<\/title>/.exec(response.body)?.[1];
    const searchValue = /<input[^>]*name="q"[^>]*value="([^"]*)"/.exec(response.body)?.[1];
    expect({
      status: response.status,
      contentType: response.contentType,
      title,
      searchValue,
      location: response.location,
    }).toEqual({
      status: 200,
      contentType: htmlType,
      title: "Playground",
      searchValue: "",
      location: undefined,
    });
  });
});

describe("the stats route and note usage", () => {
  function usageOf(root: string): HostUsage {
    return {
      entries: [{ at: "2025-12-31T00:00:00.000Z", repo: root, note: "deploy", reason: "load" }],
      sizeOf: () => ({ words: 2, tokens: 1 }),
    };
  }

  test("/stats is 404 Not Found without a usage log", async () => {
    const options = await optionsFor(files);
    expect(routeRequest(get("/stats"), options)).toStrictEqual(
      statusOf("Not Found", { status: 404, contentType: plainType }),
    );
  });

  test("/stats with a usage log gives a stats page with a row per note and its usage", async () => {
    const options = await optionsFor(files);
    const response = routeRequest(get("/stats"), { ...options, usage: usageOf(options.repo.root) });
    const title = /<title>([^<]*)<\/title>/.exec(response.body)?.[1];
    expect({
      status: response.status,
      contentType: response.contentType,
      title,
      table: response.body.includes('<table class="stats">'),
      deployRow: response.body.includes(
        '<tr><td><a href="/path/ops%2Fdeploy.md">deploy</a></td><td>1</td><td>0</td>',
      ),
      refreshRow: response.body.includes(
        '<tr><td><a href="/path/cache%2Frefresh.md">refresh</a></td><td>0</td><td>0</td><td>never</td>',
      ),
    }).toStrictEqual({
      status: 200,
      contentType: htmlType,
      title: "Stats",
      table: true,
      deployRow: true,
      refreshRow: true,
    });
  });

  test("a note page with a usage log shows its size and usage lines", async () => {
    const options = await optionsFor(files);
    const response = routeRequest(get("/path/ops%2Fdeploy.md"), {
      ...options,
      usage: usageOf(options.repo.root),
    });
    expect(response.body).toMatch(
      /<p>path: ops\/deploy\.md<\/p>\n<p>size: 2 words, ~1 token when loaded<\/p>\n<p>usage: used 1 time \(load 1\), last used [^<]*<\/p>\n<p>agent status: /,
    );
  });

  test("a POST to /stats is 405 Method Not Allowed, not the stats page", async () => {
    const options = await optionsFor(files);
    const response = routeRequest(
      { method: "POST", url: "/stats", host: validHost },
      { ...options, usage: usageOf(options.repo.root) },
    );
    expect(response).toStrictEqual(
      statusOf("Method Not Allowed", { status: 405, contentType: plainType }),
    );
  });
});
