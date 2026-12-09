import { describe, expect, test } from "vite-plus/test";
import { type Either, left, right } from "@zambil/core/either";
import { type RunningHost, startHost, type StartHostOptions } from "./start-host.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { formFakes } from "../server/form-fakes.ts";
import { request as httpRequest } from "node:http";
import { join } from "node:path";
import { loadRepo } from "@zambil/core/load-repo";
import type { RenderWording } from "@zambil/core/render-wording";
import { writeFile } from "node:fs/promises";
import { writeTestRepo } from "@zambil/core/write-test-repo";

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

interface PollUntilOptions {
  ms: number;
}

interface PollBodyOptions {
  pattern: RegExp;
  ms: number;
}

interface NextStepOptions {
  ms: number;
}

function noteText(description: string): string {
  return `---\ndescription: ${description}\n---\nBody text.\n`;
}

function loadOrFail(root: string): ConfigurationRepo {
  const loaded = loadRepo(root);
  if (!loaded.ok) {
    throw new Error(`loadRepo failed: ${loaded.error.message}`);
  }
  return loaded.value;
}

function reloadFrom(root: string): () => Either<string, ConfigurationRepo> {
  return () => {
    const loaded = loadRepo(root);
    return loaded.ok ? right(loaded.value) : left(loaded.error.message);
  };
}

function startWithRoot(root: string, options: StartWithRootOptions = {}): Promise<RunningHost> {
  return startHost(loadOrFail(root), {
    port: 0,
    token: "test-token",
    save: () => Promise.resolve(right(undefined)),
    ...formFakes(),
    wording: testWording,
    reload: reloadFrom(root),
    now: fixedNow,
    warn: options.warn ?? (() => {}),
  });
}

async function pollUntil(check: () => boolean, options: PollUntilOptions): Promise<void> {
  const deadline = Date.now() + options.ms;
  while (!check() && Date.now() < deadline) {
    await delay(50);
  }
}

async function pollBody(url: string, options: PollBodyOptions): Promise<string> {
  const deadline = Date.now() + options.ms;
  let body = "";
  while (Date.now() < deadline) {
    body = await (await fetch(url)).text();
    if (options.pattern.test(body)) {
      return body;
    }
    await delay(50);
  }
  return body;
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
    const root = await writeTestRepo({
      "cache/refresh-today.md": noteText("Refresh today."),
    });
    const host = await startWithRoot(root);
    try {
      expect(host.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);
    } finally {
      await host.close();
    }
  });

  test("GET / answers 200 with an html page that lists a note", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": noteText("Refresh today."),
    });
    const host = await startWithRoot(root);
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

  test("GET / lists a note file written after start within three seconds", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": noteText("Refresh today."),
    });
    const host = await startWithRoot(root);
    try {
      await writeFile(join(root, "cache/fresh-note.md"), noteText("Written after start."));
      const body = await pollBody(host.url, { pattern: /fresh-note/, ms: 3000 });
      expect(body).toMatch(/fresh-note/);
    } finally {
      await host.close();
    }
  });

  test("GET / lists a note file written after the repo was loaded and before the host started", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": noteText("Refresh today."),
    });
    const loaded = loadOrFail(root);
    await writeFile(join(root, "cache/early-note.md"), noteText("Written before the watch."));
    // A macOS folder watch also reports the changes of the last moments before it starts: wait them out.
    await delay(500);
    const host = await startHost(loaded, {
      port: 0,
      token: "test-token",
      save: () => Promise.resolve(right(undefined)),
      ...formFakes(),
      wording: testWording,
      reload: reloadFrom(root),
      now: fixedNow,
      warn: () => {},
    });
    try {
      const body = await pollBody(host.url, { pattern: /early-note/, ms: 3000 });
      expect(body).toMatch(/early-note/);
    } finally {
      await host.close();
    }
  });

  test("GET /search finds a word in a note's text", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": noteText("Refresh today."),
      "ops/deploy.md": "---\ndescription: Ship it.\n---\nRun the release checklist.\n",
    });
    const host = await startWithRoot(root);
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

  test("GET /search finds text written to a note after start within three seconds", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": noteText("Refresh today."),
    });
    const host = await startWithRoot(root);
    try {
      await writeFile(
        join(root, "cache/refresh-today.md"),
        "---\ndescription: Refresh today.\n---\nNow with a kettle.\n",
      );
      const body = await pollBody(`${host.url}search?q=kettle`, {
        pattern: /<main>[\s\S]*cache%2Frefresh-today\.md[\s\S]*<\/main>/,
        ms: 3000,
      });
      expect(body).toMatch(/<main>[\s\S]*cache%2Frefresh-today\.md[\s\S]*<\/main>/);
    } finally {
      await host.close();
    }
  });

  test("GET /events answers with a text/event-stream", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": noteText("Refresh today."),
    });
    const host = await startWithRoot(root);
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

  test("an open /events stream sends a message after a .md file changes", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": noteText("Refresh today."),
    });
    const host = await startWithRoot(root);
    const controller = new AbortController();
    try {
      const response = await fetch(new URL("/events", host.url), { signal: controller.signal });
      const reader = response.body?.getReader();
      if (reader === undefined) {
        throw new Error("the /events response has no body");
      }
      await writeFile(join(root, "cache/fresh-note.md"), noteText("Written after start."));
      let received = "";
      for (let step = 0; step < 5; step += 1) {
        const next = await nextStep(reader, { ms: 1000 });
        if (next.kind !== "chunk") {
          break;
        }
        received += next.text;
        if (/data:/.test(received)) {
          break;
        }
      }
      expect(received).toMatch(/data:/);
    } finally {
      controller.abort();
      await host.close();
    }
  });

  test("a request other than GET gets 405", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": noteText("Refresh today."),
    });
    const host = await startWithRoot(root);
    try {
      const response = await fetch(host.url, { method: "POST" });
      expect(response.status).toBe(405);
    } finally {
      await host.close();
    }
  });

  test("GET of a note path shows that note with 200", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": noteText("Refresh today."),
    });
    const host = await startWithRoot(root);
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
    const root = await writeTestRepo({
      "cache/refresh-today.md": noteText("Refresh today."),
    });
    const host = await startWithRoot(root);
    try {
      const response = await fetch(new URL("/path/%E0%A4%A", host.url));
      expect(response.status).toBe(400);
    } finally {
      await host.close();
    }
  });

  test("a note path with no note or file behind it gets 404", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": noteText("Refresh today."),
    });
    const host = await startWithRoot(root);
    try {
      const response = await fetch(
        new URL(`/path/${encodeURIComponent("cache/missing-note.md")}`, host.url),
      );
      expect(response.status).toBe(404);
    } finally {
      await host.close();
    }
  });

  test("a failed reload after a change is passed to warn and the last repo keeps being served", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": noteText("Refresh today."),
    });
    const warnings: string[] = [];
    const host = await startHost(loadOrFail(root), {
      port: 0,
      token: "test-token",
      save: () => Promise.resolve(right(undefined)),
      ...formFakes(),
      wording: testWording,
      reload: () => left("broken on purpose"),
      now: fixedNow,
      warn: (message) => {
        warnings.push(message);
      },
    });
    try {
      await writeFile(join(root, "cache/fresh-after-failure.md"), noteText("Written after start."));
      await pollUntil(() => warnings.length > 0, { ms: 3000 });
      expect(warnings.join("\n")).toMatch(/broken on purpose/);
      const response = await fetch(host.url);
      const body = await response.text();
      expect(response.status).toBe(200);
      expect(body).toMatch(/refresh-today/);
      expect(body).not.toMatch(/fresh-after-failure/);
    } finally {
      await host.close();
    }
  });

  test("close ends an open /events stream", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": noteText("Refresh today."),
    });
    const host = await startWithRoot(root);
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
  root: string;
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
    reload: reloadFrom(options.root),
    now: fixedNow,
    warn: () => {},
  };
}

describe("startHost editor without a bundle (contract)", () => {
  test("the asset gives 404 and the edit page is the plain textarea", async () => {
    const root = await writeTestRepo({
      "cache/refresh-today.md": noteText("Refresh today."),
    });
    const host = await startWithRoot(root);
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
    const root = await writeTestRepo({ "cache/refresh-today.md": noteText("Refresh today.") });
    const host = await startHost(loadOrFail(root), postOptionsFor({ root, calls: [] }));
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
    const root = await writeTestRepo({ "cache/refresh-today.md": noteText("Refresh today.") });
    const host = await startHost(loadOrFail(root), postOptionsFor({ root, calls: [] }));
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
    const root = await writeTestRepo({ "cache/refresh-today.md": fileText });
    const calls: Array<{ path: string; text: string; expectedHash: string }> = [];
    const host = await startHost(loadOrFail(root), postOptionsFor({ root, calls }));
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
