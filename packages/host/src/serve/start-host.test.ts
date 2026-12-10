import { expect, test } from "vite-plus/test";
import { type RunningHost, startHost, type StartHostOptions } from "./start-host.ts";
import { connect } from "node:net";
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
  save?: StartHostOptions["save"];
}

function startOn(root: string, options: StartOnOptions = {}): Promise<RunningHost> {
  const loaded = loadRepo(root);
  if (!loaded.ok) {
    throw new Error(`loadRepo failed: ${loaded.error.message}`);
  }
  return startHost(loaded.value, {
    port: 0,
    token: "test-token",
    save: options.save ?? (() => Promise.resolve(right(undefined))),
    ...formFakes(),
    wording: testWording,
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
