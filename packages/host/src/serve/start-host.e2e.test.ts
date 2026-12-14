import type { RenderWording } from "@zambil/core/render-wording";
import { expect, test } from "vite-plus/test";
import { type RunningHost, startHost } from "./start-host.ts";
import { connect } from "node:net";
import { request as httpRequest } from "node:http";
import { join } from "node:path";
import { networkInterfaces } from "node:os";
import { rm } from "node:fs/promises";
import { formFakes } from "../server/form-fakes.ts";
import { loadRepo } from "@zambil/core/load-repo";
import { right } from "@zambil/core/either";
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
    save: () => Promise.resolve(right(undefined)),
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
