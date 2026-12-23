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
  /** The folders that are symbolic links, by path, and the real folder of each. */
  folderLinks?: Record<string, string>;
}

function missingFile(path: string): Error {
  return Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });
}

function notALink(path: string): Error {
  return Object.assign(new Error(`EINVAL: ${path}`), { code: "EINVAL" });
}

/** Runs `work` and settles with its result, or rejects with what it throws. */
function settle<T>(work: () => T): Promise<T> {
  return new Promise((resolve) => {
    resolve(work());
  });
}

/** An in-memory disk: the files and the folders by path, and the symbolic links by path. */
function fakeDisk(start: FakeDiskOptions) {
  const disk = {
    files: new Map(Object.entries(start.files)),
    links: new Map(Object.entries(start.links)),
    folders: new Set<string>(),
  };
  function requireFile(path: string): FakeFile {
    const file = disk.files.get(path);
    if (file === undefined) throw missingFile(path);
    return file;
  }
  const textFiles: TextFileSystem = {
    realpath: (path) =>
      settle(() => {
        const names = [...disk.files.keys(), ...disk.links.keys()];
        const isFolder = names.some((name) => dirname(name) === path);
        if (isFolder) return start.folderLinks?.[path] ?? path;
        const target = disk.links.get(path) ?? path;
        requireFile(target);
        return target;
      }),
    readlink: (path) =>
      settle(() => {
        const target = disk.links.get(path);
        if (target !== undefined) return target;
        if (disk.files.has(path)) throw notALink(path);
        throw missingFile(path);
      }),
    stat: (path) => settle(() => ({ mode: requireFile(path).mode })),
    makeFolder: (path) =>
      settle(() => {
        disk.folders.add(path);
      }),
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
  test("writes the target of a dangling symbolic link, creating its folder, and the link stays a link", async () => {
    const home = "/home/ada";
    const target = join(home, "dotfiles", "settings.json");
    const link = join(home, "settings.json");
    const { textFiles, disk } = fakeDisk({ files: {}, links: { [link]: target } });
    const replaced = await replaceText(link, { text: "{}\n", files: textFiles });
    expect({
      replaced,
      link: disk.links.get(link),
      text: disk.files.get(target)?.text,
      mode: disk.files.get(target)?.mode,
      paths: [...disk.files.keys()],
      folders: [...disk.folders],
    }).toEqual({
      replaced: { ok: true, value: link },
      link: target,
      text: "{}\n",
      mode: 0o666,
      paths: [target],
      folders: [join(home, "dotfiles")],
    });
  });

  test("follows a chain of links with relative targets, each against its own folder", async () => {
    const home = "/home/ada";
    const first = join(home, ".config", "app.json");
    const second = join(home, "dotfiles", "app.json");
    const last = join(home, "sync", "app.json");
    const { textFiles, disk } = fakeDisk({
      files: {},
      links: { [first]: "../dotfiles/app.json", [second]: "../sync/app.json" },
    });
    const replaced = await replaceText(first, { text: "{}\n", files: textFiles });
    expect({
      replaced,
      first: disk.links.get(first),
      second: disk.links.get(second),
      paths: [...disk.files.keys()],
      folders: [...disk.folders],
    }).toEqual({
      replaced: { ok: true, value: first },
      first: "../dotfiles/app.json",
      second: "../sync/app.json",
      paths: [last],
      folders: [join(home, "sync")],
    });
  });

  test("counts the .. of a link from the real folder when the link's folder is a link itself", async () => {
    const home = "/home/ada";
    const link = join(home, ".claude", "settings.json");
    const { textFiles, disk } = fakeDisk({
      files: {},
      links: { [link]: "../shared/settings.json" },
      folderLinks: { [join(home, ".claude")]: "/data/dotfiles/claude" },
    });
    await replaceText(link, { text: "{}\n", files: textFiles });
    expect([...disk.files.keys()]).toEqual(["/data/dotfiles/shared/settings.json"]);
  });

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

  test("a chain of symbolic links that never ends is an error, and nothing is written", async () => {
    const a = "/home/ada/a.json";
    const b = "/home/ada/b.json";
    const { textFiles, disk } = fakeDisk({ files: {}, links: { [a]: b, [b]: a } });
    const replaced = await replaceText(a, { text: "new", files: textFiles });
    expect({ replaced, paths: [...disk.files.keys()] }).toEqual({
      replaced: { ok: false, error: `cannot read ${a}: too many symbolic links` },
      paths: [],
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
