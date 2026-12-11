import { describe, expect, test } from "vite-plus/test";
import {
  isLoopback,
  type RunningHost,
  startHost,
  type StartHostOptions,
  urlHost,
} from "./start-host.ts";
import type { SimulateRequest, SimulateSession, UsageSource } from "../server/host-types.ts";
import { connect } from "node:net";
import { notePath } from "../server/route-notes.ts";
import type { UsageEntry } from "@zambil/core/usage-entry";
import { createHash } from "node:crypto";
import { formFakes } from "../server/form-fakes.ts";
import { request as httpRequest } from "node:http";
import { join } from "node:path";
import { networkInterfaces } from "node:os";
import { loadRepo } from "@zambil/core/load-repo";
import { reloadPolicy } from "../page/page-shell.ts";
import type { RenderWording } from "@zambil/core/render-wording";
import { right } from "@zambil/core/either";
import { rm } from "node:fs/promises";
import { writeTestRepo } from "@zambil/core/write-test-repo";

const testWording: RenderWording = {
  openNote: (target) => `Open ${target}.`,
  openExpired: (target) => `${target} has expired.`,
  loadCommand: (target) => `zambil load ${target}`,
};

function noteText(description: string): string {
  return `---\ndescription: ${description}\n---\nBody text.\n`;
}

interface StatusWithHostOptions {
  host: string;
}

function eventsStatusWithHost(url: string, options: StatusWithHostOptions): Promise<number> {
  return new Promise((resolve, reject) => {
    const outgoing = httpRequest(
      new URL("/events", url),
      { headers: { host: options.host } },
      (response) => {
        resolve(response.statusCode ?? 0);
        response.destroy();
      },
    );
    outgoing.on("error", reject);
    outgoing.end();
  });
}

interface StartOnOptions {
  hostname?: string;
  save?: StartHostOptions["save"];
  simulate?: SimulateSession;
  playgroundDeadlineMs?: number;
  usage?: UsageSource;
}

function startOn(root: string, options: StartOnOptions = {}): Promise<RunningHost> {
  const loaded = loadRepo(root);
  if (!loaded.ok) {
    throw new Error(`loadRepo failed: ${loaded.error.message}`);
  }
  return startHost(loaded.value, {
    port: 0,
    hostname: options.hostname,
    token: "test-token",
    save: options.save ?? (() => Promise.resolve(right(undefined))),
    ...formFakes(),
    wording: testWording,
    simulate: options.simulate,
    playgroundDeadlineMs: options.playgroundDeadlineMs,
    usage: options.usage,
    reload: () => {
      const reloaded = loadRepo(root);
      return reloaded.ok
        ? { ok: true, value: reloaded.value }
        : { ok: false, error: "reload failed" };
    },
    now: () => new Date("2026-01-01T00:00:00Z"),
    warn: () => {},
  });
}

test("POST to /events is answered 405, not as an event stream", async () => {
  const root = await writeTestRepo({
    "cache/refresh-today.md": noteText("Refresh today."),
  });
  const host = await startOn(root);
  try {
    const response = await fetch(new URL("/events", host.url), { method: "POST" });
    expect(response.status).toBe(405);
    expect(response.headers.get("content-type")).toStrictEqual("text/plain; charset=utf-8");
  } finally {
    await host.close();
  }
});

test("GET of a path other than /events is not an event stream", async () => {
  const root = await writeTestRepo({
    "cache/refresh-today.md": noteText("Refresh today."),
  });
  const host = await startOn(root);
  try {
    const response = await fetch(new URL("/eventsx", host.url));
    expect(response.headers.get("content-type")).toStrictEqual("text/plain; charset=utf-8");
  } finally {
    await host.close();
  }
});

test("a note whose file is gone from disk after start gets 404", async () => {
  const root = await writeTestRepo({
    "cache/refresh-today.md": noteText("Refresh today."),
  });
  const host = await startOn(root);
  try {
    await rm(join(root, "cache/refresh-today.md"));
    const response = await fetch(
      new URL(`/path/${encodeURIComponent("cache/refresh-today.md")}`, host.url),
    );
    expect(response.status).toBe(404);
  } finally {
    await host.close();
  }
});

test("close still works after a stream's client has disconnected", async () => {
  const root = await writeTestRepo({
    "cache/refresh-today.md": noteText("Refresh today."),
  });
  const host = await startOn(root);
  const controller = new AbortController();
  const response = await fetch(new URL("/events", host.url), { signal: controller.signal });
  expect(response.status).toBe(200);
  controller.abort();
  await new Promise((resolve) => setTimeout(resolve, 50));
  await host.close();
});

test("after close resolves, a new connection to the same port is refused", async () => {
  const root = await writeTestRepo({
    "cache/refresh-today.md": noteText("Refresh today."),
  });
  const host = await startOn(root);
  await host.close();
  await expect(fetch(host.url)).rejects.toThrow("fetch failed");
});

test("every page carries the content security policy as a header, so frame-ancestors holds", async () => {
  const root = await writeTestRepo({
    "cache/refresh-today.md": noteText("Refresh today."),
  });
  const host = await startOn(root);
  try {
    const response = await fetch(host.url);
    expect(response.headers.get("content-security-policy")).toStrictEqual(reloadPolicy());
  } finally {
    await host.close();
  }
});

test("a GET of /events with a foreign Host is refused with 403, as other paths are", async () => {
  const root = await writeTestRepo({
    "cache/refresh-today.md": noteText("Refresh today."),
  });
  const host = await startOn(root);
  try {
    expect(await eventsStatusWithHost(host.url, { host: "evil.example" })).toBe(403);
  } finally {
    await host.close();
  }
});

test("the host url names 127.0.0.1, the address the host is bound to", async () => {
  const root = await writeTestRepo({
    "cache/refresh-today.md": noteText("Refresh today."),
  });
  const host = await startOn(root);
  try {
    expect(new URL(host.url).hostname).toStrictEqual("127.0.0.1");
  } finally {
    await host.close();
  }
});

/** This machine's own IPv4 addresses outside loopback; none when it has no network. */
function networkAddresses(): string[] {
  const addresses: string[] = [];
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal) {
        addresses.push(entry.address);
      }
    }
  }
  return addresses;
}

interface ConnectOutcomeOptions {
  host: string;
  waitMs: number;
}

/**
 * Whether a TCP connect to `host` on `port` is taken, refused, or left unanswered for `waitMs`. Linux
 * refuses a loopback address nothing listens on; macOS answers only 127.0.0.1 and leaves the rest
 * unanswered.
 */
function connectOutcome(
  port: number,
  options: ConnectOutcomeOptions,
): Promise<"connected" | "refused" | "unanswered"> {
  return new Promise((resolve) => {
    const socket = connect(port, options.host);
    socket.setTimeout(options.waitMs);
    socket.on("connect", () => {
      socket.destroy();
      resolve("connected");
    });
    socket.on("error", () => {
      resolve("refused");
    });
    socket.on("timeout", () => {
      socket.destroy();
      resolve("unanswered");
    });
  });
}

test("the host takes no connection on another address, such as 127.0.0.2", async ({ skip }) => {
  const root = await writeTestRepo({
    "cache/refresh-today.md": noteText("Refresh today."),
  });
  const host = await startOn(root);
  try {
    const port = Number(new URL(host.url).port);
    const addresses = ["127.0.0.2", ...networkAddresses()];
    const outcomes = await Promise.all(
      addresses.map((address) => connectOutcome(port, { host: address, waitMs: 1000 })),
    );
    // An unanswered probe proves nothing; with no probe answered, a pass would show nothing.
    if (outcomes.every((outcome) => outcome === "unanswered")) {
      skip(
        "no address on this machine answers a connect, so nothing can show where the host listens",
      );
    }
    const taken = addresses.filter((_address, index) => outcomes[index] === "connected");
    expect(taken).toStrictEqual([]);
  } finally {
    await host.close();
  }
});

test("on 0.0.0.0 the host answers another address and a Host naming another port", async ({
  skip,
}) => {
  const [address] = networkAddresses();
  if (address === undefined) skip("this machine has no address outside loopback");
  const root = await writeTestRepo({
    "cache/refresh-today.md": noteText("Refresh today."),
  });
  const host = await startOn(root, { hostname: "0.0.0.0" });
  try {
    const port = new URL(host.url).port;
    const status = await eventsStatusWithHost(`http://${address}:${port}/`, {
      host: "localhost:8080",
    });
    expect({ status, loopback: host.loopback, url: host.url }).toStrictEqual({
      status: 200,
      loopback: false,
      url: `http://127.0.0.1:${port}/`,
    });
  } finally {
    await host.close();
  }
});

test("an empty hostname listens beyond loopback, so the host says it is not loopback", async () => {
  const root = await writeTestRepo({
    "cache/refresh-today.md": noteText("Refresh today."),
  });
  const host = await startOn(root, { hostname: "" });
  try {
    expect(host.loopback).toBe(false);
  } finally {
    await host.close();
  }
});

test("on 127.0.0.2 the printed URL is served, not refused for its Host", async ({ skip }) => {
  const root = await writeTestRepo({
    "cache/refresh-today.md": noteText("Refresh today."),
  });
  const host = await startOn(root, { hostname: "127.0.0.2" }).catch(() => undefined);
  if (host === undefined) {
    skip("this machine cannot listen on 127.0.0.2");
    return;
  }
  try {
    const response = await fetch(host.url);
    expect({ status: response.status, loopback: host.loopback }).toStrictEqual({
      status: 200,
      loopback: true,
    });
  } finally {
    await host.close();
  }
});

test("by default the host is on loopback", async () => {
  const root = await writeTestRepo({
    "cache/refresh-today.md": noteText("Refresh today."),
  });
  const host = await startOn(root);
  try {
    expect(host.loopback).toBe(true);
  } finally {
    await host.close();
  }
});

test("isLoopback is true for a bound 127.x, ::1 or ::ffff:127.x address only", () => {
  const addresses = [
    "127.0.0.1",
    "127.0.0.2",
    "::1",
    "::ffff:127.0.0.1",
    "0.0.0.0",
    "::",
    "10.0.0.5",
    "::ffff:10.0.0.5",
  ];
  expect(addresses.map(isLoopback)).toStrictEqual([
    true,
    true,
    true,
    true,
    false,
    false,
    false,
    false,
  ]);
});

test("urlHost opens a wildcard on 127.0.0.1 and brackets an IPv6 address", () => {
  const addresses = ["0.0.0.0", "::", "10.0.0.5", "fe80::1"];
  expect(addresses.map(urlHost)).toStrictEqual(["127.0.0.1", "127.0.0.1", "10.0.0.5", "[fe80::1]"]);
});

test("a request target that is not a valid URL gets an HTTP answer and the host keeps serving", async () => {
  const root = await writeTestRepo({
    "cache/refresh-today.md": noteText("Refresh today."),
  });
  const host = await startOn(root);
  try {
    const port = Number(new URL(host.url).port);
    const statusLine = await new Promise<string>((resolve, reject) => {
      const socket = connect(port, "127.0.0.1", () => {
        socket.write("GET http://[ HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n");
      });
      let received = "";
      socket.on("data", (chunk) => {
        received += chunk.toString();
      });
      socket.on("error", reject);
      socket.on("close", () => resolve(received.split("\r\n")[0] ?? ""));
    });
    expect(statusLine).toMatch(/^HTTP\/1\.1 400 /);
    const response = await fetch(host.url);
    expect(response.status).toBe(200);
  } finally {
    await host.close();
  }
});

interface RawAnswer {
  status: number;
  contentType: string | undefined;
  body: string;
}

function postRaw(url: string, payload: Buffer): Promise<RawAnswer> {
  return new Promise((resolve, reject) => {
    const outgoing = httpRequest(
      new URL("/save/cache%2Frefresh-today.md", url),
      { method: "POST", headers: { "content-length": payload.byteLength } },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => {
          const bytes = Buffer.concat(chunks);
          const body = bytes.toString("utf8");
          resolve({
            status: response.statusCode ?? 0,
            contentType: response.headers["content-type"],
            body,
          });
        });
      },
    );
    outgoing.on("error", reject);
    outgoing.end(payload);
  });
}

test("a POST body over 1 MiB is answered 413 with the Payload Too Large text", async () => {
  const root = await writeTestRepo({
    "cache/refresh-today.md": noteText("Refresh today."),
  });
  const host = await startOn(root);
  try {
    const answer = await postRaw(host.url, Buffer.alloc(1024 * 1024 + 1, 0x61));
    expect(answer).toStrictEqual({
      status: 413,
      contentType: "text/plain; charset=utf-8",
      body: "Payload Too Large",
    });
  } finally {
    await host.close();
  }
});

test("a POST body that is not valid UTF-8 is answered 400 with the Bad Request text", async () => {
  const root = await writeTestRepo({
    "cache/refresh-today.md": noteText("Refresh today."),
  });
  const host = await startOn(root);
  try {
    const answer = await postRaw(host.url, Buffer.from([0xff, 0xfe, 0xfd]));
    expect(answer).toStrictEqual({
      status: 400,
      contentType: "text/plain; charset=utf-8",
      body: "Bad Request",
    });
  } finally {
    await host.close();
  }
});

test("a save that throws is answered 500 with the Internal Server Error text, and the host keeps serving", async () => {
  const fileText = noteText("Refresh today.");
  const root = await writeTestRepo({ "cache/refresh-today.md": fileText });
  const host = await startOn(root, {
    save: () => {
      throw new Error("disk full");
    },
  });
  try {
    const form = new URLSearchParams({
      text: "Refreshed.\n",
      hash: createHash("sha256").update(fileText, "utf8").digest("hex"),
      token: "test-token",
    });
    const answer = await postRaw(host.url, Buffer.from(form.toString(), "utf8"));
    expect(answer).toStrictEqual({
      status: 500,
      contentType: "text/plain; charset=utf-8",
      body: "Internal Server Error",
    });
    const after = await fetch(host.url);
    expect(after.status).toBe(200);
  } finally {
    await host.close();
  }
});

describe("playground", () => {
  const playgroundNote = "cache/refresh-today.md";

  function playgroundTurn(context: string): Awaited<ReturnType<SimulateSession>>[number] {
    return { step: { kind: "session-start" }, context, notes: [], matches: [], problem: undefined };
  }

  function recordingSimulate(calls: SimulateRequest[]): SimulateSession {
    return (...[, request]) => {
      calls.push(request);
      return Promise.resolve([playgroundTurn("Morning & plan")]);
    };
  }

  function playgroundRoot(): Promise<string> {
    return writeTestRepo({ [playgroundNote]: noteText("Refresh today.") });
  }

  test("GET /playground?step=start replays one step and answers the turn's context as HTML", async () => {
    const calls: SimulateRequest[] = [];
    const host = await startOn(await playgroundRoot(), { simulate: recordingSimulate(calls) });
    try {
      const response = await fetch(new URL("/playground?step=start", host.url));
      const body = await response.text();
      const [context] = [
        ...body.matchAll(/<pre class="playground-context">([\s\S]*?)<\/pre>/g),
      ].map((match) => match[1]);
      expect({
        status: response.status,
        contentType: response.headers.get("content-type"),
        context,
        calls,
      }).toEqual({
        status: 200,
        contentType: "text/html; charset=utf-8",
        context: "Morning &amp; plan",
        calls: [{ steps: [{ kind: "session-start" }], folder: undefined }],
      });
    } finally {
      await host.close();
    }
  });

  test("a cross-site fetch of /playground is refused with 403 and never replays; same-origin is answered 200", async () => {
    const calls: SimulateRequest[] = [];
    const host = await startOn(await playgroundRoot(), { simulate: recordingSimulate(calls) });
    try {
      const crossSite = await fetch(new URL("/playground?step=start", host.url), {
        headers: { "sec-fetch-site": "cross-site" },
      });
      const sameOrigin = await fetch(new URL("/playground?step=start", host.url), {
        headers: { "sec-fetch-site": "same-origin" },
      });
      expect({
        crossSite: crossSite.status,
        sameOrigin: sameOrigin.status,
        calls: calls.length,
      }).toEqual({
        crossSite: 403,
        sameOrigin: 200,
        calls: 1,
      });
    } finally {
      await host.close();
    }
  });

  test("a replay that never settles answers 500 at the deadline, and the next replay still answers", async () => {
    let calls = 0;
    const simulate: SimulateSession = () => {
      calls += 1;
      return calls === 1 ? new Promise(() => {}) : Promise.resolve([playgroundTurn("Second")]);
    };
    const host = await startOn(await playgroundRoot(), {
      simulate,
      playgroundDeadlineMs: 50,
    });
    try {
      const stuck = await fetch(new URL("/playground?step=start", host.url));
      const next = await fetch(new URL("/playground?step=start", host.url));
      expect({ stuck: stuck.status, next: next.status, calls }).toEqual({
        stuck: 500,
        next: 200,
        calls: 2,
      });
    } finally {
      await host.close();
    }
  });

  test("GET /playground?do=start is redirected with 303 to /playground?step=start", async () => {
    const calls: SimulateRequest[] = [];
    const host = await startOn(await playgroundRoot(), { simulate: recordingSimulate(calls) });
    try {
      const response = await fetch(new URL("/playground?do=start", host.url), {
        redirect: "manual",
      });
      expect({
        status: response.status,
        location: response.headers.get("location"),
      }).toEqual({ status: 303, location: "/playground?step=start" });
    } finally {
      await host.close();
    }
  });

  test("a replay that rejects is answered 500 Internal Server Error, and the next request still gets 200", async () => {
    let attempts = 0;
    const simulate: SimulateSession = () => {
      attempts += 1;
      if (attempts === 1) return Promise.reject(new Error("replay failed"));
      return Promise.resolve([playgroundTurn("Morning & plan")]);
    };
    const host = await startOn(await playgroundRoot(), { simulate });
    try {
      const failed = await fetch(new URL("/playground?step=start", host.url));
      const failedBody = await failed.text();
      const next = await fetch(new URL("/playground?step=start", host.url));
      await next.text();
      expect({
        failedStatus: failed.status,
        failedBody,
        nextStatus: next.status,
      }).toEqual({
        failedStatus: 500,
        failedBody: "Internal Server Error",
        nextStatus: 200,
      });
    } finally {
      await host.close();
    }
  });

  test("two playground requests at once replay one at a time", async () => {
    let running = 0;
    let maxRunning = 0;
    const simulate: SimulateSession = async () => {
      running += 1;
      maxRunning = Math.max(maxRunning, running);
      await new Promise((resolve) => setTimeout(resolve, 20));
      running -= 1;
      return [playgroundTurn("Morning & plan")];
    };
    const host = await startOn(await playgroundRoot(), { simulate });
    try {
      const [first, second] = await Promise.all([
        fetch(new URL("/playground?step=start", host.url)),
        fetch(new URL("/playground?step=start", host.url)),
      ]);
      expect({ statuses: [first.status, second.status], maxRunning }).toEqual({
        statuses: [200, 200],
        maxRunning: 1,
      });
    } finally {
      await host.close();
    }
  });

  test("POST /playground is not a replay: the simulate is never called", async () => {
    const calls: SimulateRequest[] = [];
    const host = await startOn(await playgroundRoot(), { simulate: recordingSimulate(calls) });
    try {
      const response = await fetch(new URL("/playground?step=start", host.url), { method: "POST" });
      await response.text();
      expect({ calls }).toEqual({ calls: [] });
    } finally {
      await host.close();
    }
  });
});

function decodeHtml(text: string): string {
  return text
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

/** As a browser submits a GET form: every line break of a value is sent as CRLF (HTML form entry list). */
function crlf(text: string): string {
  return text.replace(/\r\n|\r|\n/g, "\r\n");
}

interface FormAnswer {
  status: number;
  location: string | undefined;
}

function answerOf(url: URL, headers: Record<string, string>): Promise<FormAnswer> {
  return new Promise((resolve, reject) => {
    const outgoing = httpRequest(url, { headers }, (response) => {
      resolve({ status: response.statusCode ?? 0, location: response.headers.location });
      response.resume();
    });
    outgoing.on("error", reject);
    outgoing.end();
  });
}

interface SendFormOptions {
  href: string;
  prompt: string;
}

/** Sends the page's own form at `href` as a browser does: its hidden steps and the prompt, line breaks as CRLF. */
async function sendForm(base: string, options: SendFormOptions): Promise<FormAnswer> {
  const page = await (await fetch(new URL(options.href, base))).text();
  const form = new URLSearchParams();
  for (const match of page.matchAll(/<input type="hidden" name="step" value="([^"]*)">/g)) {
    form.append("step", crlf(decodeHtml(match[1] ?? "")));
  }
  form.append("prompt", crlf(options.prompt));
  form.append("cwd", "");
  form.append("do", "prompt");
  const query = form.toString();
  return answerOf(new URL(`/playground?${query}`, base), {
    "sec-fetch-site": "same-origin",
    accept: "text/html",
  });
}

test("the page's own form, sent as a browser sends it, stays under the host's header limit", async () => {
  const echoSimulate: SimulateSession = (...[, request]) =>
    Promise.resolve(
      request.steps.map((step) => ({
        step,
        context: "",
        notes: [],
        matches: [],
        problem: undefined,
      })),
    );
  const root = await writeTestRepo({ "a.md": "---\ndescription: A.\n---\nBody.\n" });
  const loaded = loadRepo(root);
  if (!loaded.ok) throw new Error(loaded.error.message);
  const host = await startHost(loaded.value, {
    port: 0,
    token: "t",
    save: () => Promise.resolve(right(undefined)),
    ...formFakes(),
    wording: {
      openNote: (target) => `Open ${target}.`,
      openExpired: (target) => `${target} has expired.`,
      loadCommand: (target) => `zambil load ${target}`,
    },
    simulate: echoSimulate,
    reload: () => ({ ok: true, value: loaded.value }),
    now: () => new Date("2026-01-01T00:00:00Z"),
    warn: () => {},
  });
  try {
    // The user sends prompts of 800 characters, mostly line breaks, until the host says no more fits.
    const lineBreaks = "\n".repeat(799);
    const prompt = `x${lineBreaks}`;
    let href = "/playground";
    let answer = await sendForm(host.url, { href, prompt });
    while (answer.status === 303 && answer.location !== undefined) {
      href = answer.location;
      answer = await sendForm(host.url, { href, prompt });
    }
    expect(answer.status).toBe(200);
    // On the last session the host took, a full prompt box of CJK still gets an answer, not 431.
    const last = await sendForm(host.url, { href, prompt: "中".repeat(800) });
    expect(last.status).not.toBe(431);
  } finally {
    await host.close();
  }
});

interface FakeUsage {
  source: UsageSource;
  onEntries: ((entries: readonly UsageEntry[]) => void) | undefined;
  stopCalls: number;
}

/** A usage log that gives `initial` on read and keeps the `onEntries` its watch was given. */
function fakeUsage(initial: readonly UsageEntry[]): FakeUsage {
  const fake: FakeUsage = {
    source: {
      read: () => Promise.resolve(initial),
      watch: (onEntries) => {
        fake.onEntries = onEntries;
        return () => {
          fake.stopCalls += 1;
        };
      },
      sizeOf: () => ({ words: 2, tokens: 3 }),
    },
    onEntries: undefined,
    stopCalls: 0,
  };
  return fake;
}

const usageAt = "2026-01-01T00:00:00.000Z";

interface UsageEntryOptions {
  note: string;
  reason: UsageEntry["reason"];
}

function usageEntry(root: string, options: UsageEntryOptions): UsageEntry {
  return { at: usageAt, repo: root, note: options.note, reason: options.reason };
}

interface TimeoutOptions {
  milliseconds: number;
}

function withTimeout<T>(promise: Promise<T>, options: TimeoutOptions): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`no answer within ${options.milliseconds} ms`));
    }, options.milliseconds);
  });
  return Promise.race([promise, timeout]).finally(() => {
    clearTimeout(timer);
  });
}

interface ReadUntilOptions {
  marker: string;
}

/** Reads the stream until `marker` arrives, and gives everything read so far. */
async function readUntil(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  options: ReadUntilOptions,
): Promise<string> {
  const decoder = new TextDecoder();
  let text = "";
  while (!text.includes(options.marker)) {
    const chunk = await withTimeout(reader.read(), { milliseconds: 2000 });
    if (chunk.done) break;
    text += decoder.decode(chunk.value, { stream: true });
  }
  return text;
}

async function openEvents(url: string): Promise<ReadableStreamDefaultReader<Uint8Array>> {
  const response = await fetch(new URL("/events", url));
  const reader = response.body?.getReader();
  if (reader === undefined) throw new Error("the /events answer has no body");
  return reader;
}

interface UsedFrameOptions {
  note: string;
  reason: UsageEntry["reason"];
}

/** The `used` frame that the host sends for the note named `options.note` of the repo at `root`. */
function usedFrame(root: string, options: UsedFrameOptions): string {
  const loaded = loadRepo(root);
  if (!loaded.ok) {
    throw new Error(`loadRepo failed: ${loaded.error.message}`);
  }
  const found = loaded.value.notes.find((candidate) => candidate.name === options.note);
  if (found === undefined) throw new Error(`no note named ${options.note}`);
  const payload = JSON.stringify({
    name: found.name,
    href: notePath(found),
    reason: options.reason,
  });
  return `event: used\ndata: ${payload}\n\n`;
}

const usageNote = "cache/refresh-today.md";

test("with usage, the entries read once show on /stats as one use of their note", async () => {
  const root = await writeTestRepo({ [usageNote]: noteText("Refresh today.") });
  const fake = fakeUsage([usageEntry(root, { note: "refresh-today", reason: "load" })]);
  const host = await startOn(root, { usage: fake.source });
  try {
    const response = await fetch(new URL("/stats", host.url));
    const body = await response.text();
    expect(body).toMatch(/<a href="[^"]*">refresh-today<\/a><\/td><td>1<\/td>/);
  } finally {
    await host.close();
  }
});

test("a load entry for a note of this repo reaches an open /events stream as a used event", async () => {
  const root = await writeTestRepo({ [usageNote]: noteText("Refresh today.") });
  const fake = fakeUsage([]);
  const host = await startOn(root, { usage: fake.source });
  try {
    const expected = usedFrame(root, { note: "refresh-today", reason: "load" });
    const reader = await openEvents(host.url);
    fake.onEntries?.([usageEntry(root, { note: "refresh-today", reason: "load" })]);
    const text = await readUntil(reader, { marker: expected });
    await reader.cancel();
    expect(text).toStrictEqual(expected);
  } finally {
    await host.close();
  }
});

test("an offer entry and an entry of another repo send nothing; the load entry after them is the only frame", async () => {
  const root = await writeTestRepo({ [usageNote]: noteText("Refresh today.") });
  const fake = fakeUsage([]);
  const host = await startOn(root, { usage: fake.source });
  try {
    const expected = usedFrame(root, { note: "refresh-today", reason: "load" });
    const reader = await openEvents(host.url);
    fake.onEntries?.([
      usageEntry(root, { note: "refresh-today", reason: "offer" }),
      usageEntry("/elsewhere/repo", { note: "refresh-today", reason: "load" }),
      usageEntry(root, { note: "refresh-today", reason: "load" }),
    ]);
    const text = await readUntil(reader, { marker: expected });
    await reader.cancel();
    expect(text).toStrictEqual(expected);
  } finally {
    await host.close();
  }
});

test("close calls the stop function of the usage watch", async () => {
  const root = await writeTestRepo({ [usageNote]: noteText("Refresh today.") });
  const fake = fakeUsage([]);
  const host = await startOn(root, { usage: fake.source });
  await host.close();
  expect(fake.stopCalls).toBe(1);
});

test("without usage, /stats is 404", async () => {
  const root = await writeTestRepo({ [usageNote]: noteText("Refresh today.") });
  const host = await startOn(root);
  try {
    const response = await fetch(new URL("/stats", host.url));
    expect(response.status).toBe(404);
  } finally {
    await host.close();
  }
});
