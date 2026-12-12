import { basename, dirname } from "node:path";
import { describe, expect, test } from "vite-plus/test";
import { keepSessionNotes, readSessionNotes } from "./session-notes.ts";
import type { HookRequest } from "@zambil/core/harness";
import { sessionFileMaxAge } from "./session-file.ts";
import type { RenameOptions, SessionFileDisk, WriteFileOptions } from "./session-file.ts";
const now = new Date(2026, 10, 27, 9, 0);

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

describe("session notes, start hooks", () => {
  test("a subagent-start without agent_id keeps the main session's notes", async () => {
    const { disk } = fakeDisk(now.getTime());
    const options = {
      environment: { home: "/home/ada", workingFolder: "/", cacheHome: "/home/ada/.cache" },
      now,
      disk,
    };
    const prompt: HookRequest = {
      input: { kind: "prompt", hook: "prompt", prompt: "hi" },
      session: { sessionId: "s1" },
    };
    await keepSessionNotes(prompt, { ...options, before: {}, added: { a: "v1" } });
    const unnamed: HookRequest = {
      input: { kind: "plain", hook: "subagent-start" },
      session: { sessionId: "s1" },
    };
    await readSessionNotes(unnamed, options);
    expect(await readSessionNotes(prompt, options)).toEqual({ ok: true, value: { a: "v1" } });
  });

  test("only session-start removes old session files, not subagent-start", async () => {
    const { disk, files } = fakeDisk(now.getTime());
    const options = {
      environment: { home: "/home/ada", workingFolder: "/", cacheHome: "/home/ada/.cache" },
      now,
      disk,
    };
    const old: HookRequest = {
      input: { kind: "prompt", hook: "prompt", prompt: "hi" },
      session: { sessionId: "old" },
    };
    await keepSessionNotes(old, { ...options, before: {}, added: { a: "v1" } });
    const folder = "/home/ada/.cache/zambil/sessions";
    const oldFile = files.get(`${folder}/old.json`);
    if (oldFile === undefined) throw new Error("old.json was not written");
    oldFile.modifiedMs = now.getTime() - sessionFileMaxAge - 1000;
    const subagent: HookRequest = {
      input: { kind: "plain", hook: "subagent-start" },
      session: { sessionId: "s1", agentId: "a1" },
    };
    await readSessionNotes(subagent, options);
    expect(await disk.readFolder(folder)).toEqual(["old.json"]);
  });
});
