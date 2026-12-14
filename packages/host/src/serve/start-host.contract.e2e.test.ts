import { describe, expect, test } from "vite-plus/test";
import { type Either, left, right } from "@zambil/core/either";
import { type RunningHost, startHost } from "./start-host.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { setTimeout as delay } from "node:timers/promises";
import { formFakes } from "../server/form-fakes.ts";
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

describe("startHost with the real folder watch (e2e)", () => {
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
});
