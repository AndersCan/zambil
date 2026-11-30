import { chmod, mkdir, mkdtemp, realpath, symlink, writeFile } from "node:fs/promises";
import { describe, expect, test } from "vite-plus/test";
import { join } from "node:path";
import { nodeFolders, stableProgramPath } from "./node-folders.ts";
import { tmpdir } from "node:os";

describe("nodeFolders", () => {
  test("keeps a folder that a manager updates, also below a linked home, and leaves out a shell link", async () => {
    const root = await realpath(await mkdtemp(join(tmpdir(), "zambil-node-")));
    const installed = join(root, "installs", "24.1.0", "bin");
    await mkdir(installed, { recursive: true });
    await writeFile(join(installed, "node"), "#!/bin/sh\n");
    await chmod(join(installed, "node"), 0o755);
    const shims = join(root, "shims");
    await mkdir(shims);
    await symlink(join(installed, "node"), join(shims, "node"));
    const shell = join(root, "multishells", "4242_1");
    await mkdir(join(root, "multishells"));
    await symlink(join(root, "installs", "24.1.0"), shell);
    const linkedHome = join(root, "home");
    await symlink(root, linkedHome);
    expect(
      await Promise.all([
        nodeFolders({ searchPath: [shims] }),
        nodeFolders({ searchPath: [join(shell, "bin")] }),
        nodeFolders({ searchPath: [installed] }),
        nodeFolders({ searchPath: [root] }),
        nodeFolders({ searchPath: [join(linkedHome, "shims")] }),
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

async function writeProgram(path: string): Promise<void> {
  await writeFile(path, "#!/bin/sh\n");
  await chmod(path, 0o755);
}

describe("stableProgramPath", () => {
  test("goes through the installed folder when zambil is next to node in a shell link", async () => {
    const root = await realpath(await mkdtemp(join(tmpdir(), "zambil-program-")));
    const installed = join(root, "installs", "24.1.0", "bin");
    await mkdir(installed, { recursive: true });
    await Promise.all([
      writeProgram(join(installed, "node")),
      writeProgram(join(installed, "zambil")),
    ]);
    const shell = join(root, "multishells", "4242_1");
    await mkdir(join(root, "multishells"));
    await symlink(join(root, "installs", "24.1.0"), shell);
    const throughShell = join(shell, "bin", "zambil");
    const elsewhere = join(root, "pnpm", "zambil");
    const searchPath = [join(shell, "bin")];
    expect(
      await Promise.all([
        stableProgramPath(throughShell, { searchPath }),
        stableProgramPath(join(installed, "zambil"), { searchPath: [installed] }),
        stableProgramPath(elsewhere, { searchPath }),
      ]),
    ).toEqual([join(installed, "zambil"), join(installed, "zambil"), elsewhere]);
  });
});
