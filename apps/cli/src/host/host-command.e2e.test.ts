import type { CommandOutput, CommandRunOptions } from "../command.ts";
import { type HostFiles, runHost } from "./host-command.ts";
import { left, right } from "@zambil/core/either";
import type { NoteSearch } from "@zambil/embed/open-note-search";
import { mkdtemp } from "node:fs/promises";
import { join as joinPath } from "node:path";
import { tmpdir } from "node:os";
import { writeTestSearchFiles } from "@zambil/embed/write-test-search-files";
import { describe, expect, test } from "vite-plus/test";
import { writeTestRepo } from "@zambil/core/write-test-repo";

interface Captured {
  stdout: string;
  stderr: string;
}

interface RunWithOptions {
  captured: Captured;
  onWrite?: () => void;
  files?: HostFiles;
}

/** Runs `runHost` with `args`. Output goes to `captured`. `onWrite` runs after each write to standard output. */
function runWith(args: string[], options: RunWithOptions): Promise<number> {
  const output: CommandOutput = {
    write: (text: string) => {
      options.captured.stdout += text;
      options.onWrite?.();
    },
    error: (text: string) => {
      options.captured.stderr += text;
    },
  };
  const runOptions: CommandRunOptions = {
    args,
    config: { environment: { home: "/home/ada", workingFolder: "/" } },
    input: { readAll: () => Promise.reject(new Error("read standard input")) },
    output,
    now: new Date(2026, 10, 27),
  };
  return runHost(runOptions, options.files);
}

/** Runs `runHost` and stops it as soon as it prints its address, so that it returns 0. */
function runUntilPrinted(args: string[]): { code: Promise<number>; captured: Captured } {
  const captured: Captured = { stdout: "", stderr: "" };
  const code = runWith(args, { captured, onWrite: () => process.emit("SIGINT") });
  return { code, captured };
}

describe("runHost", () => {
  test("--host 0.0.0.0 prints a 127.0.0.1 address to open and warns that anyone can reach it", async () => {
    const root = await writeTestRepo({ "a.md": "---\nhooks: session-start\n---\nA.\n" });
    const { code, captured } = runUntilPrinted(["--host", "0.0.0.0", "--port=0", "--repo", root]);
    expect(await code).toBe(0);
    expect(captured.stdout).toMatch(/^zambil host: http:\/\/127\.0\.0\.1:\d+\n$/);
    expect(captured.stderr).toStrictEqual(
      "zambil host: listening on 0.0.0.0; anyone who can reach this port can read and edit your notes.\n",
    );
  });

  test("a note page names the --repo the host was given in the command it prints", async () => {
    const root = await writeTestRepo({
      "a.md": "---\nhooks: session-start\n---\nSee [[b]].\n",
      "b.md": "---\nhooks: session-start\n---\nB.\n",
    });
    const captured: Captured = { stdout: "", stderr: "" };
    const printed = Promise.withResolvers<string>();
    const code = runWith(["--port=0", "--repo", root], {
      captured,
      onWrite: () => printed.resolve(captured.stdout),
    });
    const origin = (await printed.promise).replace("zambil host: ", "").trim();
    const page = await fetch(new URL(`/path/${encodeURIComponent("a.md")}`, origin));
    process.emit("SIGINT");
    expect(await code).toBe(0);
    expect(await page.text()).toMatch(/zambil load b --repo/);
  });

  test("the printed line is the origin of the address, without a trailing slash", async () => {
    const root = await writeTestRepo({ "a.md": "---\nhooks: session-start\n---\nA.\n" });
    const { code, captured } = runUntilPrinted(["--port=0", "--repo", root]);
    expect(await code).toBe(0);
    expect(captured.stdout).toMatch(/^zambil host: http:\/\/127\.0\.0\.1:\d+\n$/);
    expect(captured.stderr).toStrictEqual("");
  });
});

describe("runHost editor bundle", () => {
  test("GET /assets/editor.js is 200 with the bundle, and the Edit page loads it", async () => {
    const root = await writeTestRepo({ "a.md": "---\nhooks: session-start\n---\nA.\n" });
    const bundle = "export const editor = 1;";
    const captured: Captured = { stdout: "", stderr: "" };
    const printed = Promise.withResolvers<string>();
    const code = runWith(["--port=0", "--repo", root], {
      captured,
      onWrite: () => printed.resolve(captured.stdout),
      files: { readEditorScript: () => Promise.resolve(bundle) },
    });
    const origin = (await printed.promise).replace("zambil host: ", "").trim();
    const asset = await fetch(new URL("/assets/editor.js", origin));
    const edit = await fetch(new URL(`/edit/${encodeURIComponent("a.md")}`, origin));
    const page = await edit.text();
    process.emit("SIGINT");
    expect(await code).toBe(0);
    expect(asset.status).toBe(200);
    expect(asset.headers.get("content-type")).toMatch(/^text\/javascript/);
    expect(await asset.text()).toBe(bundle);
    expect(page).toMatch(/src="\/assets\/editor\.js"/);
  });
});

describe("runHost search model", () => {
  test("opens the search model once across a save and a playground replay", async () => {
    const root = await writeTestRepo({ "a.md": "---\ndescription: First.\n---\nA.\n" });
    const environment = {
      home: await mkdtemp(joinPath(tmpdir(), "zambil-host-")),
      workingFolder: "/",
    };
    const written = await writeTestSearchFiles(environment, { root, texts: [] });
    expect(written.ok).toBe(true);
    const search: NoteSearch = {
      search: () => Promise.resolve(left("unused")),
      index: () => Promise.resolve(right({ path: "", texts: 0, embedded: 0 })),
    };
    let opens = 0;
    const captured: Captured = { stdout: "", stderr: "" };
    const printed = Promise.withResolvers<string>();
    const output: CommandOutput = {
      write: (text: string) => {
        captured.stdout += text;
        if (captured.stdout.includes("zambil host: ")) printed.resolve(captured.stdout);
      },
      error: (text: string) => {
        captured.stderr += text;
      },
    };
    const code = runHost(
      {
        args: ["--port=0", "--repo", root],
        config: { environment },
        input: { readAll: () => Promise.reject(new Error("read standard input")) },
        output,
        now: new Date(2026, 10, 27),
      },
      {
        readEditorScript: () => Promise.resolve(undefined),
        openNoteSearch: () => {
          opens += 1;
          return Promise.resolve(right(search));
        },
      },
    );
    const origin = (await printed.promise).replace("zambil host: ", "").trim();
    const headers = { host: new URL(origin).host };
    const page = await (await fetch(new URL("/edit/a.md", origin), { headers })).text();
    const token = /name="token" value="([^"]*)"/.exec(page)?.[1] ?? "";
    const hash = /name="hash" value="([^"]*)"/.exec(page)?.[1] ?? "";
    const save = await fetch(new URL("/save/a.md", origin), {
      method: "POST",
      headers: { ...headers, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        text: "---\ndescription: Second.\n---\nA.\n",
        hash,
        token,
      }).toString(),
      redirect: "manual",
    });
    const opensAfterSave = opens;
    const replay = await fetch(new URL("/playground?step=prompt:find+the+note", origin), {
      headers,
    });
    await replay.text();
    process.emit("SIGINT");
    expect(await code).toBe(0);
    expect({
      saved: save.status,
      replayed: replay.status,
      opensAfterSave,
      opensAfterReplay: opens,
    }).toEqual({ saved: 303, replayed: 200, opensAfterSave: 1, opensAfterReplay: 1 });
  });
});
