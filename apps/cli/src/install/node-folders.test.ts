import { describe, expect, test } from "vite-plus/test";
import { dirname, join } from "node:path";
import { nodeFolders, stableProgramPath } from "./node-folders.ts";
import { findOnPath } from "../path/find-on-path.ts";
import type { NodeFoldersFiles } from "./node-folders.ts";

interface FakeTree {
  /** The folders and files that exist, by their real path; their parent folders exist too. */
  paths: string[];
  /** The executable files, by their real path. */
  executables: string[];
  /** The symbolic links, by path. */
  links: Record<string, string>;
}

/** An in-memory tree: a path resolves through its links, and every folder on the way must exist. */
function fakeNodeFiles(tree: FakeTree): NodeFoldersFiles {
  const known = new Set<string>();
  for (const path of [...tree.paths, ...tree.executables]) {
    for (let folder = path; folder !== "/"; folder = dirname(folder)) known.add(folder);
  }
  const executables = new Set(tree.executables);
  const links = new Map(Object.entries(tree.links));
  function resolve(path: string): string {
    let current = "/";
    for (const part of path.split("/").filter((name) => name !== "")) {
      current = join(current, part);
      const link = links.get(current);
      if (link !== undefined) current = resolve(link);
      else if (!known.has(current)) {
        throw Object.assign(new Error(`ENOENT: ${current}`), { code: "ENOENT" });
      }
    }
    return current;
  }
  return {
    realpath: (path) => new Promise((done) => done(resolve(path))),
    isExecutable: (path) => {
      try {
        return executables.has(resolve(path));
      } catch {
        return false;
      }
    },
  };
}

describe("nodeFolders", () => {
  test("keeps a folder that a manager updates, also below a linked home, and leaves out a shell link", async () => {
    const root = "/srv/zambil";
    const installs = join(root, "installs");
    const installed = join(installs, "24.1.0", "bin");
    const shims = join(root, "shims");
    const shell = join(root, "multishells", "4242_1");
    const linkedHome = join(root, "home");
    const files = fakeNodeFiles({
      paths: [
        root,
        installs,
        join(installs, "24.1.0"),
        installed,
        shims,
        join(root, "multishells"),
      ],
      executables: [join(installed, "node")],
      links: {
        [join(shims, "node")]: join(installed, "node"),
        [shell]: join(installs, "24.1.0"),
        [linkedHome]: root,
      },
    });
    expect(
      await Promise.all([
        nodeFolders({ searchPath: [shims], files }),
        nodeFolders({ searchPath: [join(shell, "bin")], files }),
        nodeFolders({ searchPath: [installed], files }),
        nodeFolders({ searchPath: [root], files }),
        nodeFolders({ searchPath: [join(linkedHome, "shims")], files }),
      ]),
    ).toEqual([
      [shims, installed],
      [installed],
      [installed],
      [],
      [join(linkedHome, "shims"), installed],
    ]);
  });
});

describe("stableProgramPath", () => {
  test("goes through the installed folder when zambil is next to node in a shell link", async () => {
    const root = "/srv/zambil";
    const installs = join(root, "installs");
    const installed = join(installs, "24.1.0", "bin");
    const shell = join(root, "multishells", "4242_1");
    const throughShell = join(shell, "bin", "zambil");
    const elsewhere = join(root, "pnpm", "zambil");
    const files = fakeNodeFiles({
      paths: [root, installs, join(installs, "24.1.0"), installed, join(root, "multishells")],
      executables: [join(installed, "node"), join(installed, "zambil")],
      links: { [shell]: join(installs, "24.1.0") },
    });
    const searchPath = [join(shell, "bin")];
    expect(
      await Promise.all([
        stableProgramPath(throughShell, { searchPath, files }),
        stableProgramPath(join(installed, "zambil"), { searchPath: [installed], files }),
        stableProgramPath(elsewhere, { searchPath, files }),
      ]),
    ).toEqual([join(installed, "zambil"), join(installed, "zambil"), elsewhere]);
  });
});

describe("nodeFolders errors", () => {
  test("when node cannot be resolved, its own folder is kept", async () => {
    const files: NodeFoldersFiles = {
      realpath: (path) =>
        path === "/usr/bin/node"
          ? Promise.reject(new Error("EACCES: denied"))
          : Promise.resolve(path),
      isExecutable: (path) => path === "/usr/bin/node",
    };
    expect(await nodeFolders({ searchPath: ["/usr/bin"], files })).toEqual(["/usr/bin"]);
  });
});

describe("findOnPath", () => {
  test("skips a relative folder and returns the first absolute folder with an executable", () => {
    const found = findOnPath("node", {
      searchPath: ["relative/bin", "/opt/bin", "/usr/bin"],
      isExecutable: (path) => path.startsWith("/opt") || path.startsWith("/usr"),
    });
    expect(found).toBe("/opt/bin/node");
  });

  test("without a fake, the real disk finds a program that the shell runs", () => {
    expect(findOnPath("sh", { searchPath: ["/nonexistent", "/bin", "/usr/bin"] })).toMatch(/\/sh$/);
  });
});
