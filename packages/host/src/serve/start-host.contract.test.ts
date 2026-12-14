import { describe, expect, test } from "vite-plus/test";
import { type Either, left, right } from "@zambil/core/either";
import { type RunningHost, startHost, type StartHostOptions } from "./start-host.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { formFakes } from "../server/form-fakes.ts";
import { request as httpRequest } from "node:http";
import { loadRepo } from "@zambil/core/load-repo";
import type { RenderWording } from "@zambil/core/render-wording";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";
import type { RepoFiles } from "@zambil/core/repo-file-access";

const testWording: RenderWording = {
  openNote: (target) => `Open ${target}.`,
  openExpired: (target) => `${target} has expired.`,
  loadCommand: (target) => `zambil load ${target}`,
};

function fixedNow(): Date {
  return new Date("2026-01-01T00:00:00Z");
}

type StreamStep = { kind: "chunk"; text: string } | { kind: "ended" } | { kind: "silent" };

interface StartWithRootOptions {
  warn?: (message: string) => void;
}

interface NextStepOptions {
  ms: number;
}

function noteText(description: string): string {
  return `---\ndescription: ${description}\n---\nBody text.\n`;
}

const repoRoot = "/repo";

/** A watch that never fires, so the fake repo is never watched on disk. */
function noWatch(): () => void {
  return () => {};
}

function loadOrFail(files: RepoFiles): ConfigurationRepo {
  const loaded = loadRepo(repoRoot, { files });
  if (!loaded.ok) {
    throw new Error(`loadRepo failed: ${loaded.error.message}`);
  }
  return loaded.value;
}

function reloadFrom(files: RepoFiles): () => Either<string, ConfigurationRepo> {
  return () => {
    const loaded = loadRepo(repoRoot, { files });
    return loaded.ok ? right(loaded.value) : left(loaded.error.message);
  };
}

function startWithFiles(
  files: RepoFiles,
  options: StartWithRootOptions = {},
): Promise<RunningHost> {
  return startHost(loadOrFail(files), {
    port: 0,
    token: "test-token",
    save: () => Promise.resolve(right(undefined)),
    ...formFakes(),
    wording: testWording,
    reload: reloadFrom(files),
    now: fixedNow,
    warn: options.warn ?? (() => {}),
    watchNotes: noWatch,
  });
}

function nextStep(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  options: NextStepOptions,
): Promise<StreamStep> {
  const silent = delay(options.ms).then((): StreamStep => ({ kind: "silent" }));
  const read = reader.read().then(
    (result): StreamStep =>
      result.done
        ? { kind: "ended" }
        : { kind: "chunk", text: new TextDecoder().decode(result.value) },
    (): StreamStep => ({ kind: "ended" }),
  );
  return Promise.race([read, silent]);
}

describe("startHost", () => {
  test("the url is http on 127.0.0.1 at the bound port, with a trailing slash", async () => {
    const files = memoryRepoFiles(repoRoot, {
      "cache/refresh-today.md": noteText("Refresh today."),
    });
    const host = await startWithFiles(files);
    try {
      expect(host.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);
    } finally {
      await host.close();
    }
  });

  test("GET / answers 200 with an html page that lists a note", async () => {
    const files = memoryRepoFiles(repoRoot, {
      "cache/refresh-today.md": noteText("Refresh today."),
    });
    const host = await startWithFiles(files);
    try {
      const response = await fetch(host.url);
      const body = await response.text();
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toMatch(/text\/html/);
      expect(body).toMatch(/refresh-today/);
    } finally {
      await host.close();
    }
  });

  test("GET /search finds a word in a note's text", async () => {
    const files = memoryRepoFiles(repoRoot, {
      "cache/refresh-today.md": noteText("Refresh today."),
      "ops/deploy.md": "---\ndescription: Ship it.\n---\nRun the release checklist.\n",
    });
    const host = await startWithFiles(files);
    try {
      const response = await fetch(`${host.url}search?q=checklist`);
      const body = await response.text();
      expect(response.status).toBe(200);
      expect(body).toMatch(/<main>[\s\S]*href="\/path\/ops%2Fdeploy\.md"[\s\S]*<\/main>/);
      expect(body).not.toMatch(/<main>[\s\S]*refresh-today[\s\S]*<\/main>/);
    } finally {
      await host.close();
    }
  });

  test("GET /events answers with a text/event-stream", async () => {
    const files = memoryRepoFiles(repoRoot, {
      "cache/refresh-today.md": noteText("Refresh today."),
    });
    const host = await startWithFiles(files);
    const controller = new AbortController();
    try {
      const response = await fetch(new URL("/events", host.url), { signal: controller.signal });
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toMatch(/text\/event-stream/);
    } finally {
      controller.abort();
      await host.close();
    }
  });

  test("a request other than GET gets 405", async () => {
    const files = memoryRepoFiles(repoRoot, {
      "cache/refresh-today.md": noteText("Refresh today."),
    });
    const host = await startWithFiles(files);
    try {
      const response = await fetch(host.url, { method: "POST" });
      expect(response.status).toBe(405);
    } finally {
      await host.close();
    }
  });

  test("GET of a note path shows that note with 200", async () => {
    const files = memoryRepoFiles(repoRoot, {
      "cache/refresh-today.md": noteText("Refresh today."),
    });
    const host = await startWithFiles(files);
    try {
      const response = await fetch(
        new URL(`/path/${encodeURIComponent("cache/refresh-today.md")}`, host.url),
      );
      const body = await response.text();
      expect(response.status).toBe(200);
      expect(body).toMatch(/Body text/);
    } finally {
      await host.close();
    }
  });

  test("a note path that does not decode gets 400", async () => {
    const files = memoryRepoFiles(repoRoot, {
      "cache/refresh-today.md": noteText("Refresh today."),
    });
    const host = await startWithFiles(files);
    try {
      const response = await fetch(new URL("/path/%E0%A4%A", host.url));
      expect(response.status).toBe(400);
    } finally {
      await host.close();
    }
  });

  test("a note path with no note or file behind it gets 404", async () => {
    const files = memoryRepoFiles(repoRoot, {
      "cache/refresh-today.md": noteText("Refresh today."),
    });
    const host = await startWithFiles(files);
    try {
      const response = await fetch(
        new URL(`/path/${encodeURIComponent("cache/missing-note.md")}`, host.url),
      );
      expect(response.status).toBe(404);
    } finally {
      await host.close();
    }
  });

  test("close ends an open /events stream", async () => {
    const files = memoryRepoFiles(repoRoot, {
      "cache/refresh-today.md": noteText("Refresh today."),
    });
    const host = await startWithFiles(files);
    const controller = new AbortController();
    let closed = false;
    async function closeOnce(): Promise<void> {
      if (!closed) {
        closed = true;
        await host.close();
      }
    }
    try {
      const response = await fetch(new URL("/events", host.url), { signal: controller.signal });
      const reader = response.body?.getReader();
      if (reader === undefined) {
        throw new Error("the /events response has no body");
      }
      await closeOnce();
      const step = await nextStep(reader, { ms: 3000 });
      expect(step.kind).toBe("ended");
    } finally {
      controller.abort();
      await closeOnce();
    }
  });
});

interface PostBytesOptions {
  baseUrl: string;
  path: string;
  body: Buffer;
}

interface PostAnswer {
  status: number;
  location: string | undefined;
}

function postBytes(options: PostBytesOptions): Promise<PostAnswer> {
  return new Promise<PostAnswer>((resolve, reject) => {
    const request = httpRequest(
      new URL(options.path, options.baseUrl),
      {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          "content-length": String(options.body.length),
        },
      },
      (response) => {
        response.resume();
        resolve({ status: response.statusCode ?? 0, location: response.headers.location });
      },
    );
    request.on("error", reject);
    request.end(options.body);
  });
}

interface PostOptionsFor {
  files: RepoFiles;
  calls: Array<{ path: string; text: string; expectedHash: string }>;
}

function postOptionsFor(options: PostOptionsFor): StartHostOptions {
  return {
    port: 0,
    token: "test-token",
    ...formFakes(),
    save: (...args) => {
      const [note, request] = args;
      options.calls.push({
        path: note.path,
        text: request.text,
        expectedHash: request.expectedHash,
      });
      return Promise.resolve(right(undefined));
    },
    wording: testWording,
    reload: reloadFrom(options.files),
    now: fixedNow,
    warn: () => {},
    watchNotes: noWatch,
  };
}

describe("startHost editor without a bundle (contract)", () => {
  test("the asset gives 404 and the edit page is the plain textarea", async () => {
    const files = memoryRepoFiles(repoRoot, {
      "cache/refresh-today.md": noteText("Refresh today."),
    });
    const host = await startWithFiles(files);
    try {
      const asset = await fetch(`${host.url}assets/editor.js`);
      expect(asset.status).toBe(404);
      const edit = await fetch(`${host.url}edit/${encodeURIComponent("cache/refresh-today.md")}`);
      const body = await edit.text();
      expect(body).toMatch(/<textarea name="text"/);
      expect(body).not.toMatch(/editor\.js/);
    } finally {
      await host.close();
    }
  });
});

describe("startHost POST bodies (contract)", () => {
  test("a POST body over 1 MiB gets 413", async () => {
    const files = memoryRepoFiles(repoRoot, {
      "cache/refresh-today.md": noteText("Refresh today."),
    });
    const host = await startHost(loadOrFail(files), postOptionsFor({ files, calls: [] }));
    try {
      const answer = await postBytes({
        baseUrl: host.url,
        path: "/save/cache%2Frefresh-today.md",
        body: Buffer.alloc(1024 * 1024 + 1, 0x61),
      });
      expect(answer.status).toStrictEqual(413);
    } finally {
      await host.close();
    }
  });

  test("a POST body that is not valid UTF-8 gets 400", async () => {
    const files = memoryRepoFiles(repoRoot, {
      "cache/refresh-today.md": noteText("Refresh today."),
    });
    const host = await startHost(loadOrFail(files), postOptionsFor({ files, calls: [] }));
    try {
      const answer = await postBytes({
        baseUrl: host.url,
        path: "/save/cache%2Frefresh-today.md",
        body: Buffer.from([0xff, 0xfe, 0xfd]),
      });
      expect(answer.status).toStrictEqual(400);
    } finally {
      await host.close();
    }
  });

  test("a good POST reaches save and gets 303 to the note's location", async () => {
    const fileText = noteText("Refresh today.");
    const files = memoryRepoFiles(repoRoot, { "cache/refresh-today.md": fileText });
    const calls: Array<{ path: string; text: string; expectedHash: string }> = [];
    const host = await startHost(loadOrFail(files), postOptionsFor({ files, calls }));
    try {
      const form = new URLSearchParams({
        text: "Refreshed.\n",
        hash: createHash("sha256").update(fileText, "utf8").digest("hex"),
        token: "test-token",
      });
      const answer = await postBytes({
        baseUrl: host.url,
        path: "/save/cache%2Frefresh-today.md",
        body: Buffer.from(form.toString(), "utf8"),
      });
      expect({ status: answer.status, location: answer.location }).toStrictEqual({
        status: 303,
        location: "/path/cache%2Frefresh-today.md?saved=1",
      });
      expect(calls).toHaveLength(1);
    } finally {
      await host.close();
    }
  });
});
