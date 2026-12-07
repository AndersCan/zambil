import { expect, test } from "vite-plus/test";
import { type RunningHost, startHost } from "./start-host.ts";
import { connect } from "node:net";
import { request as httpRequest } from "node:http";
import { join } from "node:path";
import { loadRepo } from "@zambil/core/load-repo";
import { reloadPolicy } from "../page/page-shell.ts";
import type { RenderWording } from "@zambil/core/render-wording";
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

function startOn(root: string): Promise<RunningHost> {
  const loaded = loadRepo(root);
  if (!loaded.ok) {
    throw new Error(`loadRepo failed: ${loaded.error.message}`);
  }
  return startHost(loaded.value, {
    port: 0,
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

test("the host takes no connection on another address, such as 127.0.0.2", async () => {
  const root = await writeTestRepo({
    "cache/refresh-today.md": noteText("Refresh today."),
  });
  const host = await startOn(root);
  try {
    const otherAddress = new URL(host.url);
    otherAddress.hostname = "127.0.0.2";
    await expect(fetch(otherAddress)).rejects.toThrow("fetch failed");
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
    expect(statusLine).toMatch(/^HTTP\/1\.1 \d{3} /);
    const response = await fetch(host.url);
    expect(response.status).toBe(200);
  } finally {
    await host.close();
  }
});
