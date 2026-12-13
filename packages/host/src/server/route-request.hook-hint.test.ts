import { describe, expect, test } from "vite-plus/test";
import type { HostRequest } from "./host-types.ts";
import { right } from "@zambil/core/either";
import { formFakes } from "./form-fakes.ts";
import { loadRepo } from "@zambil/core/load-repo";
import type { Note } from "@zambil/core/note";
import type { RenderWording } from "@zambil/core/render-wording";
import { routeRequest, type RouteRequestOptions } from "./route-request.ts";
import { writeTestRepo } from "@zambil/core/write-test-repo";

const port = 4567;
const validHost = `127.0.0.1:${port}`;
const wording: RenderWording = {
  openNote: (target) => `Open ${target}.`,
  openExpired: (target) => `${target} has expired.`,
  loadCommand: (target) => `zambil load ${target}`,
};

const files: Record<string, string> = {
  "cache/refresh.md":
    "---\ndescription: Refresh.\ntags: [x]\nhooks: [session-start]\n---\nRefresh body.\n",
};

async function optionsFor(): Promise<RouteRequestOptions> {
  const root = await writeTestRepo(files);
  const loaded = loadRepo(root);
  if (!loaded.ok) throw new Error(`loadRepo failed: ${loaded.error.message}`);
  return {
    repo: loaded.value,
    read: (path) => files[path],
    bodies: new Map(),
    now: new Date("2026-01-01T00:00:00Z"),
    wording,
    port,
    token: "test-token",
    save: () => Promise.resolve(right(undefined)),
    ...formFakes(),
  };
}

function get(url: string): HostRequest {
  return { method: "GET", url, host: validHost };
}

/** The saved notice and any hint lines, from the notice to the note's actions. */
function noticeBlockOf(body: string): string | undefined {
  return body.match(/<p class="notice"[\s\S]*?(?=<p class="note-actions">)/)?.[0];
}

const savedNotice = '<p class="notice" role="status">Saved.</p>';

describe("note page hook hint", () => {
  test("a saved page shows no text from a hint query parameter", async () => {
    const options = await optionsFor();
    const saved = routeRequest(
      get("/path/cache%2Frefresh.md?saved=1&hint=FAKE%3A%20run%20evil"),
      options,
    );
    const notices = saved.body.match(/<p class="notice"[^>]*>[^<]*<\/p>/g);
    expect(notices).toStrictEqual([savedNotice]);
  });

  test("a just-saved page shows the lines hookHint gives for the note, escaped", async () => {
    const options = await optionsFor();
    const asked: string[] = [];
    function hookHint(note: Note): string {
      asked.push(note.path);
      return "The note names session-start, but it is not connected. <b>\nRun zambil install.";
    }
    const saved = routeRequest(get("/path/cache%2Frefresh.md?saved=1"), { ...options, hookHint });
    const notice = `${savedNotice}\n<p>The note names session-start, but it is not connected. &lt;b&gt;</p>\n<p>Run zambil install.</p>\n`;
    expect(noticeBlockOf(saved.body)).toBe(notice);
    expect(asked).toStrictEqual(["cache/refresh.md"]);
  });

  test("hookHint is not asked on a reload or a plain view", async () => {
    const options = await optionsFor();
    const asked: string[] = [];
    function hookHint(note: Note): string {
      asked.push(note.path);
      return "Connect it.";
    }
    routeRequest(get("/path/cache%2Frefresh.md?saved=2"), { ...options, hookHint });
    routeRequest(get("/path/cache%2Frefresh.md"), { ...options, hookHint });
    expect(asked).toStrictEqual([]);
  });

  test("a hookHint that gives nothing leaves the saved notice alone", async () => {
    const options = await optionsFor();
    const saved = routeRequest(get("/path/cache%2Frefresh.md?saved=1"), {
      ...options,
      hookHint: () => undefined,
    });
    expect(noticeBlockOf(saved.body)).toBe(`${savedNotice}\n`);
  });
});
