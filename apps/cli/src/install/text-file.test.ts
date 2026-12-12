import { describe, expect, test } from "vite-plus/test";
import { basename, dirname, join } from "node:path";
import { replaceText } from "./text-file.ts";
import type { ChmodOptions, RenameOptions, TextFileSystem, WriteTextOptions } from "./text-file.ts";

interface FakeFile {
  text: string;
  mode: number;
}

interface FakeDiskOptions {
  files: Record<string, FakeFile>;
  links: Record<string, string>;
}

function missingFile(path: string): Error {
  return Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });
}

/** Runs `work` and settles with its result, or rejects with what it throws. */
function settle<T>(work: () => T): Promise<T> {
  return new Promise((resolve) => {
    resolve(work());
  });
}

/** An in-memory disk: the files by path, and the symbolic links by path. */
function fakeDisk(start: FakeDiskOptions) {
  const disk = {
    files: new Map(Object.entries(start.files)),
    links: new Map(Object.entries(start.links)),
  };
  function requireFile(path: string): FakeFile {
    const file = disk.files.get(path);
    if (file === undefined) throw missingFile(path);
    return file;
  }
  const textFiles: TextFileSystem = {
    realpath: (path) =>
      settle(() => {
        const target = disk.links.get(path);
        if (target !== undefined) return target;
        requireFile(path);
        return path;
      }),
    stat: (path) => settle(() => ({ mode: requireFile(path).mode })),
    makeFolder: () => settle(() => undefined),
    writeFile: (path: string, options: WriteTextOptions) =>
      settle(() => {
        disk.files.set(path, { text: options.text, mode: options.mode });
      }),
    chmod: (path: string, options: ChmodOptions) =>
      settle(() => {
        disk.files.set(path, { ...requireFile(path), mode: options.mode });
      }),
    rename: (path: string, options: RenameOptions) =>
      settle(() => {
        const file = requireFile(path);
        disk.files.delete(path);
        disk.files.set(options.to, file);
      }),
    remove: (path) =>
      settle(() => {
        disk.files.delete(path);
      }),
  };
  return { textFiles, disk };
}

describe("replaceText", () => {
  test("writes through a symbolic link and keeps the permissions of the file", async () => {
    const home = "/home/ada";
    const dotfiles = join(home, "dotfiles");
    const target = join(dotfiles, "settings.json");
    const link = join(home, "settings.json");
    const { textFiles, disk } = fakeDisk({
      files: { [target]: { text: "{}\n", mode: 0o600 } },
      links: { [link]: target },
    });
    const replaced = await replaceText(link, { text: '{ "model": "opus" }\n', files: textFiles });
    const paths = [...disk.files.keys()];
    const inDotfiles = paths.filter((path) => dirname(path) === dotfiles);
    const names = inDotfiles.map((path) => basename(path));
    expect({
      replaced,
      isLink: disk.links.get(link) === target,
      mode: disk.files.get(target)?.mode,
      text: disk.files.get(target)?.text,
      files: names,
      paths,
    }).toEqual({
      replaced: { ok: true, value: link },
      isLink: true,
      mode: 0o600,
      text: '{ "model": "opus" }\n',
      files: ["settings.json"],
      paths: [target],
    });
  });

  test("creates a missing file with the default permissions", async () => {
    const path = "/home/ada/notes.txt";
    const { textFiles, disk } = fakeDisk({ files: {}, links: {} });
    const replaced = await replaceText(path, { text: "hello\n", files: textFiles });
    expect({
      replaced,
      mode: disk.files.get(path)?.mode,
      text: disk.files.get(path)?.text,
      paths: [...disk.files.keys()],
    }).toEqual({
      replaced: { ok: true, value: path },
      mode: 0o666,
      text: "hello\n",
      paths: [path],
    });
  });
});

describe("replaceText errors", () => {
  test("a file that cannot be resolved or read is an error, and nothing is written", async () => {
    const path = "/home/ada/notes.txt";
    const { textFiles, disk } = fakeDisk({
      files: { [path]: { text: "old", mode: 0o644 } },
      links: {},
    });
    const denied = Object.assign(new Error("EACCES: denied"), { code: "EACCES" });
    const unresolved = await replaceText(path, {
      text: "new",
      files: { ...textFiles, realpath: () => Promise.reject(denied) },
    });
    const unstatable = await replaceText(path, {
      text: "new",
      files: { ...textFiles, stat: () => Promise.reject(new Error("stat denied")) },
    });
    expect({ unresolved, unstatable, text: disk.files.get(path)?.text }).toEqual({
      unresolved: { ok: false, error: `cannot read ${path}: EACCES: denied` },
      unstatable: { ok: false, error: `cannot read ${path}: stat denied` },
      text: "old",
    });
  });

  test("when the write fails and the partial file cannot be removed, the error still names the write", async () => {
    const path = "/home/ada/notes.txt";
    const { textFiles } = fakeDisk({ files: {}, links: {} });
    const replaced = await replaceText(path, {
      text: "new",
      files: {
        ...textFiles,
        rename: () => Promise.reject(new Error("disk full")),
        remove: () => Promise.reject(new Error("EPERM: not permitted")),
      },
    });
    expect(replaced).toEqual({ ok: false, error: `cannot write ${path}: disk full` });
  });
});
