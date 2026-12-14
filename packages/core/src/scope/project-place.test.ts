import { describe, expect, test } from "vite-plus/test";
import { findProjectPlace } from "./project-place.ts";
import type { ProjectPlaceFiles } from "./project-place.ts";
import { join, resolve } from "node:path";

/**
 * An in-memory tree: folders, files with text, and links. It answers the same way the disk does,
 * for the paths it holds, and it never touches the disk.
 */
interface FakeTree {
  folders: string[];
  texts: Record<string, string>;
  links: Record<string, string>;
}

function fakeFiles(tree: FakeTree): ProjectPlaceFiles {
  const folders = new Set(tree.folders.map((path) => resolve(path)));
  const texts = new Map(Object.entries(tree.texts).map(([path, text]) => [resolve(path), text]));
  const links = new Map(
    Object.entries(tree.links).map(([path, target]) => [resolve(path), target]),
  );
  return {
    lstat(path) {
      const full = resolve(path);
      if (links.has(full)) return { isDirectory: () => false };
      if (folders.has(full)) return { isDirectory: () => true };
      if (texts.has(full)) return { isDirectory: () => false };
      return undefined;
    },
    readText(path) {
      const text = texts.get(resolve(path));
      if (text === undefined) throw new Error(`ENOENT: ${path}`);
      return text;
    },
    realpath(path) {
      const full = resolve(path);
      for (const [link, target] of links) {
        if (full === link || full.startsWith(`${link}/`)) {
          return resolve(target, full.slice(link.length + 1));
        }
      }
      if (folders.has(full) || texts.has(full)) return full;
      throw new Error(`ENOENT: ${path}`);
    },
  };
}

describe("findProjectPlace", () => {
  test("names the git repo above the folder at any depth, a worktree by its main clone, and a folder with no repo", () => {
    const root = "/fake";
    const webshop = join(root, "git", "webshop");
    const worktree = join(root, "git", "webshop-dark-mode");
    const loose = join(root, "scratch");
    const bareWorktree = join(root, "git", "blog", "main");
    const nested = join(webshop, "trees", "fix");
    const link = join(root, "shop-link");
    const files = fakeFiles({
      folders: [
        webshop,
        join(webshop, ".git"),
        join(webshop, "apps"),
        join(webshop, "apps", "web"),
        worktree,
        loose,
        bareWorktree,
        nested,
      ],
      texts: {
        [join(worktree, ".git")]:
          `gitdir: ${join(webshop, ".git", "worktrees", "webshop-dark-mode")}\n`,
        [join(bareWorktree, ".git")]:
          `gitdir: ${join(root, "git", "blog", ".bare", "worktrees", "main")}\n`,
        [join(nested, ".git")]: "gitdir: ../../.git/worktrees/fix\n",
      },
      links: { [link]: webshop },
    });
    const home = "/home/ada";
    expect([
      findProjectPlace(join(webshop, "apps", "web"), { home, files }),
      findProjectPlace(worktree, { home, files }),
      findProjectPlace(`${webshop}/`, { home, files }),
      findProjectPlace(loose, { home, files }).projects,
      findProjectPlace(bareWorktree, { home, files }).projects,
      findProjectPlace(join(link, "apps"), { home, files }),
      findProjectPlace(nested, { home, files }).projects,
    ]).toEqual([
      { folder: join(webshop, "apps", "web"), projects: ["webshop"], home },
      { folder: worktree, projects: ["webshop", "webshop-dark-mode"], home },
      { folder: webshop, projects: ["webshop"], home },
      ["scratch"],
      ["blog", "main"],
      { folder: join(webshop, "apps"), projects: ["webshop"], home },
      ["webshop", "fix"],
    ]);
  });
});

describe("findProjectPlace remote ID", () => {
  test("names a repo by its origin as owner/name in every clone and worktree, whatever the folder", () => {
    const root = "/fake";
    const clone = join(root, "git", "shop-copy");
    const worktree = join(root, "trees", "custom-name");
    const files = fakeFiles({
      folders: [clone, join(clone, ".git"), join(clone, "src"), worktree],
      texts: {
        [join(clone, ".git", "config")]:
          '[remote "origin"]\n\turl = git@github.com:acme/webshop.git\n',
        [join(worktree, ".git")]: `gitdir: ${join(clone, ".git", "worktrees", "custom-name")}\n`,
        [join(clone, ".git", "worktrees", "custom-name", "commondir")]: "../..\n",
      },
      links: {},
    });
    const home = "/home/ada";
    expect([
      findProjectPlace(join(clone, "src"), { home, files }).projects,
      findProjectPlace(worktree, { home, files }).projects,
    ]).toEqual([
      ["acme/webshop", "shop-copy"],
      ["acme/webshop", "shop-copy", "custom-name"],
    ]);
  });
});

describe("findProjectPlace errors", () => {
  test("a folder that cannot be resolved is its own path, and a repo that cannot be found is named after the folder", () => {
    const files: ProjectPlaceFiles = {
      lstat: () => {
        throw new Error("EACCES: denied");
      },
      readText: () => {
        throw new Error("EACCES: denied");
      },
      realpath: () => {
        throw new Error("EACCES: denied");
      },
    };
    const place = findProjectPlace("/home/ada/webshop/src", { home: "/home/ada", files });
    expect(place).toEqual({
      folder: resolve("/home/ada/webshop/src"),
      projects: ["src"],
      home: "/home/ada",
    });
  });

  test("a worktree whose .git file cannot be read is named after its folder", () => {
    const files: ProjectPlaceFiles = {
      lstat: (path) =>
        path === "/home/ada/webshop/.git" ? { isDirectory: () => false } : undefined,
      readText: () => {
        throw new Error("EACCES: denied");
      },
      realpath: (path) => path,
    };
    const place = findProjectPlace("/home/ada/webshop/src", { home: "/home/ada", files });
    expect(place.projects).toEqual(["webshop"]);
  });

  test("a .git file with no gitdir line gives no remote ID and is named after its folder", () => {
    const files = fakeFiles({
      folders: ["/home/ada/webshop", "/home/ada/webshop/src"],
      texts: { "/home/ada/webshop/.git": "garbage\n" },
      links: {},
    });
    const place = findProjectPlace("/home/ada/webshop/src", { home: "/home/ada", files });
    expect(place.projects).toEqual(["webshop"]);
  });

  test("a submodule's .git file names its git folder, which is not a worktree's, so the folder is named after the repo", () => {
    const files = fakeFiles({
      folders: ["/home/ada/shop-copy", "/home/ada/shop-copy/src"],
      texts: { "/home/ada/shop-copy/.git": "gitdir: /home/ada/git/.git/modules/webshop\n" },
      links: {},
    });
    const place = findProjectPlace("/home/ada/shop-copy/src", { home: "/home/ada", files });
    expect(place.projects).toEqual(["shop-copy"]);
  });
});
