import { basename, dirname } from "node:path";
import { describe, expect, test } from "vite-plus/test";
import type { HookInput, HookRequest } from "@zambil/core/harness";
import { keepSessionNotes, readSessionNotes } from "./session-notes.ts";
import { sessionFileMaxAge } from "./session-file.ts";
import type { RenameOptions, SessionFileDisk, WriteFileOptions } from "./session-file.ts";
const now = new Date(2026, 10, 27, 9, 0);

interface RequestOptions {
  sessionId: string;
}

/** A file on the fake disk: its text and its modification time. */
interface FakeFile {
  text: string;
  modifiedMs: number;
}

/** An in-memory disk. Writes are stamped with `stamp`; `files` lets a test age a file. */
function fakeDisk(stamp: number): { disk: SessionFileDisk; files: Map<string, FakeFile> } {
  const files = new Map<string, FakeFile>();
  const disk: SessionFileDisk = {
    readFile: (path) => {
      const file = files.get(path);
      return file === undefined ? Promise.reject(missingFile(path)) : Promise.resolve(file.text);
    },
    writeFile: (path, options: WriteFileOptions) => {
      files.set(path, { text: options.text, modifiedMs: stamp });
      return Promise.resolve();
    },
    rename: (path, options: RenameOptions) => {
      const file = files.get(path);
      if (file === undefined) return Promise.reject(missingFile(path));
      files.delete(path);
      files.set(options.newPath, file);
      return Promise.resolve();
    },
    remove: (path) => {
      files.delete(path);
      return Promise.resolve();
    },
    makeFolder: () => Promise.resolve(),
    readFolder: (path) => {
      const names: string[] = [];
      for (const file of files.keys()) {
        if (dirname(file) === path) names.push(basename(file));
      }
      return Promise.resolve(names);
    },
    modifiedMs: (path) => {
      const file = files.get(path);
      return file === undefined
        ? Promise.reject(missingFile(path))
        : Promise.resolve(file.modifiedMs);
    },
  };
  return { disk, files };
}

function missingFile(path: string): Error {
  return new Error(`ENOENT: ${path}`);
}

/** A prompt reads the notes of its context, and a `session-start` starts that context again. */
function request(hook: "session-start" | "prompt", options: RequestOptions): HookRequest {
  const session = { sessionId: options.sessionId };
  const input: HookInput =
    hook === "prompt" ? { kind: "prompt", hook, prompt: "hi" } : { kind: "plain", hook };
  return { input, session };
}

describe("session notes", () => {
  test("reads a broken file as no notes, keeps no file for an unsafe id, and starts again at SessionStart", async () => {
    const { disk, files } = fakeDisk(now.getTime());
    const folder = "/home/ada/.cache/zambil/sessions";
    const options = {
      environment: { home: "/home/ada", workingFolder: "/", cacheHome: "/home/ada/.cache" },
      now,
      disk,
    };
    files.set(`${folder}/broken.json`, { text: "{ not json", modifiedMs: now.getTime() });
    files.set(`${folder}/old.json`, {
      text: '{"notes":{"a":"v1"}}\n',
      modifiedMs: now.getTime() - sessionFileMaxAge - 1000,
    });
    const unsafe = request("prompt", { sessionId: "../escape" });
    const kept = await keepSessionNotes(unsafe, { ...options, before: {}, added: { a: "v1" } });
    const broken = await readSessionNotes(request("prompt", { sessionId: "broken" }), options);
    const written = await keepSessionNotes(request("prompt", { sessionId: "s1" }), {
      ...options,
      before: { a: "v1" },
      added: { b: "v2" },
    });
    const beforeStart = await readSessionNotes(request("prompt", { sessionId: "s1" }), options);
    const started = await readSessionNotes(request("session-start", { sessionId: "s1" }), options);
    expect({
      kept,
      broken,
      written,
      beforeStart,
      started,
      unsafe: await readSessionNotes(unsafe, options),
      files: await disk.readFolder(folder),
      afterStart: await readSessionNotes(request("prompt", { sessionId: "s1" }), options),
    }).toEqual({
      kept: { ok: true, value: undefined },
      broken: { ok: true, value: {} },
      written: { ok: true, value: undefined },
      beforeStart: { ok: true, value: { a: "v1", b: "v2" } },
      started: { ok: true, value: {} },
      unsafe: { ok: true, value: {} },
      files: ["broken.json"],
      afterStart: { ok: true, value: {} },
    });
  });

  test("a session-start whose file cannot be removed gives the reason, and the hook reports it", async () => {
    const { disk } = fakeDisk(now.getTime());
    const options = {
      environment: { home: "/home/ada", workingFolder: "/", cacheHome: "/home/ada/.cache" },
      now,
      disk: {
        ...disk,
        remove: () => Promise.reject(new Error("remove failed")),
      },
    };
    const started = await readSessionNotes(request("session-start", { sessionId: "s1" }), options);
    expect(started).toEqual({ ok: false, error: "remove failed" });
  });

  test("a subagent-start starts the context of its subagent with no note, and a prompt of that subagent reads it", async () => {
    const { disk } = fakeDisk(now.getTime());
    const options = {
      environment: { home: "/home/ada", workingFolder: "/", cacheHome: "/home/ada/.cache" },
      now,
      disk,
    };
    const subagent: HookRequest = {
      input: { kind: "plain", hook: "subagent-start" },
      session: { sessionId: "s1", agentId: "a1" },
    };
    const subagentPrompt: HookRequest = {
      input: { kind: "prompt", hook: "prompt", prompt: "hi" },
      session: { sessionId: "s1", agentId: "a1" },
    };
    await keepSessionNotes(subagent, { ...options, before: {}, added: { a: "v1" } });
    const started = await readSessionNotes(subagent, options);
    const later = await readSessionNotes(subagentPrompt, options);
    expect({ started, later }).toEqual({
      started: { ok: true, value: {} },
      later: { ok: true, value: {} },
    });
  });
});
