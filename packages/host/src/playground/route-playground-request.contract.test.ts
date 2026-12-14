import { describe, expect, test } from "vite-plus/test";
import type { HostRequest, SimulateSession } from "../server/host-types.ts";
import { routePlaygroundRequest, type RouteRequestOptions } from "../server/route-request.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { formFakes } from "../server/form-fakes.ts";
import { loadRepo } from "@zambil/core/load-repo";
import type { ReadNoteFile } from "../server/host-types.ts";
import type { RenderWording } from "@zambil/core/render-wording";
import { right } from "@zambil/core/either";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";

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

function loadOrFail(root: string, files: Record<string, string>): ConfigurationRepo {
  const loaded = loadRepo(root, { files: memoryRepoFiles(root, files) });
  if (!loaded.ok) {
    throw new Error(`loadRepo failed: ${loaded.error.message}`);
  }
  return loaded.value;
}

/** Reads a note path under /repo from the same memory files the repo was loaded from. */
function readFromFiles(files: Record<string, string>): ReadNoteFile {
  return (path) => files[path.startsWith("/repo/") ? path.slice("/repo/".length) : path];
}

function optionsFor(files: Record<string, string>, repo: ConfigurationRepo): RouteRequestOptions {
  return {
    repo,
    read: readFromFiles(files),
    bodies: new Map(),
    now: new Date("2026-01-01T00:00:00Z"),
    wording: testWording,
    port: testPort,
    token: "test-token",
    save: () => Promise.resolve(right(undefined)),
    ...formFakes(),
  };
}

function sampleSetup(): RouteRequestOptions {
  return optionsFor(sampleFiles, loadOrFail("/repo", sampleFiles));
}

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

function requestFor(url: string, overrides: Partial<HostRequest> = {}): HostRequest {
  return { method: "GET", url, host: validHost, ...overrides };
}

describe("routePlaygroundRequest contract", () => {
  test("a foreign Host is 403 with the plain-text body Forbidden", async () => {
    const options = sampleSetup();
    const { simulate } = fakeSimulate();
    const response = await routePlaygroundRequest(
      requestFor("/playground", { host: "evil.example:4567" }),
      { ...options, simulate },
    );
    expect(response).toEqual({ status: 403, contentType: plainType, body: "Forbidden" });
  });

  test("fetchSite cross-site is 403 with the plain-text body Forbidden", async () => {
    const options = sampleSetup();
    const { simulate } = fakeSimulate();
    const response = await routePlaygroundRequest(
      requestFor("/playground", { fetchSite: "cross-site" }),
      { ...options, simulate },
    );
    expect(response).toEqual({ status: 403, contentType: plainType, body: "Forbidden" });
  });

  test("fetchSite same-site is 403 with the plain-text body Forbidden", async () => {
    const options = sampleSetup();
    const { simulate } = fakeSimulate();
    const response = await routePlaygroundRequest(
      requestFor("/playground", { fetchSite: "same-site" }),
      { ...options, simulate },
    );
    expect(response).toEqual({ status: 403, contentType: plainType, body: "Forbidden" });
  });

  test("fetchSite same-origin, none and undefined are allowed to get the page", async () => {
    const options = sampleSetup();
    const sites: (string | undefined)[] = ["same-origin", "none", undefined];
    const statuses = await Promise.all(
      sites.map(async (fetchSite) => {
        const { simulate } = fakeSimulate();
        const response = await routePlaygroundRequest(requestFor("/playground", { fetchSite }), {
          ...options,
          simulate,
        });
        return response.status;
      }),
    );
    expect(statuses).toEqual([200, 200, 200]);
  });

  test("a POST is 405 with the plain-text body Method Not Allowed", async () => {
    const options = sampleSetup();
    const { simulate } = fakeSimulate();
    const response = await routePlaygroundRequest(requestFor("/playground", { method: "POST" }), {
      ...options,
      simulate,
    });
    expect(response).toEqual({
      status: 405,
      contentType: plainType,
      body: "Method Not Allowed",
    });
  });

  test("another path such as /playgroundx or /playground/x is 404 with the plain-text body Not Found", async () => {
    const options = sampleSetup();
    const urls = ["/playgroundx", "/playground/x"];
    const responses = await Promise.all(
      urls.map((url) => {
        const { simulate } = fakeSimulate();
        return routePlaygroundRequest(requestFor(url), { ...options, simulate });
      }),
    );
    expect(responses).toEqual([
      { status: 404, contentType: plainType, body: "Not Found" },
      { status: 404, contentType: plainType, body: "Not Found" },
    ]);
  });

  test("/playground without options.simulate is 404 with the plain-text body Not Found", async () => {
    const options = sampleSetup();
    const response = await routePlaygroundRequest(requestFor("/playground"), options);
    expect(response).toEqual({ status: 404, contentType: plainType, body: "Not Found" });
  });

  test("a button request /playground?do=start is 303 with location /playground?step=start", async () => {
    const options = sampleSetup();
    const { simulate } = fakeSimulate();
    const response = await routePlaygroundRequest(requestFor("/playground?do=start"), {
      ...options,
      simulate,
    });
    expect({ status: response.status, location: response.location }).toEqual({
      status: 303,
      location: "/playground?step=start",
    });
  });

  test("/playground is a 200 text/html page with the title, the sidebar tree and the reload script", async () => {
    const options = sampleSetup();
    const { simulate } = fakeSimulate();
    const response = await routePlaygroundRequest(requestFor("/playground"), {
      ...options,
      simulate,
    });
    expect({
      status: response.status,
      contentType: response.contentType,
      title: response.body.includes("<title>Playground</title>"),
      tree: response.body.includes("refresh-today"),
      reload: response.body.includes('new EventSource("/events")'),
    }).toEqual({
      status: 200,
      contentType: htmlType,
      title: true,
      tree: true,
      reload: true,
    });
  });
});
