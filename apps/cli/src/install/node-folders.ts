import { basename, dirname, join } from "node:path";
import { findOnPath, isExecutableFile } from "../path/find-on-path.ts";
import { realpath } from "node:fs/promises";
import { wrap } from "@zambil/core/either";

/** How the folders reach the disk: the real links, and whether a path is an executable file. A test passes a fake. */
export interface NodeFoldersFiles {
  realpath: (path: string) => Promise<string>;
  isExecutable: (path: string) => boolean;
}

/** The real files. */
export const unsafeDiskNodeFiles: NodeFoldersFiles = {
  realpath: (path) => realpath(path),
  isExecutable: isExecutableFile,
};

/** The folders of `PATH`, in order; how the folders reach the disk, the real disk when not given. */
export interface NodeFoldersOptions {
  searchPath: string[];
  files?: NodeFoldersFiles;
}

/**
 * The folder of the `node` on the `PATH`, then the folder of the file that it links to. The first
 * one stays valid for a shim or a link that a manager updates, such as Homebrew, asdf or Volta. A
 * folder that links straight to the folder of `node` lives only as long as one shell, as with fnm, so
 * it is left out.
 */
export async function nodeFolders(options: NodeFoldersOptions): Promise<string[]> {
  const files = options.files ?? unsafeDiskNodeFiles;
  const node = findOnPath("node", {
    searchPath: options.searchPath,
    isExecutable: files.isExecutable,
  });
  if (node === undefined) return [];
  const folder = dirname(node);
  const [resolvedFolder, resolvedNode] = await Promise.all([
    wrap(files.realpath(folder)),
    wrap(files.realpath(node)),
  ]);
  if (!resolvedNode.ok) return [folder];
  const target = dirname(resolvedNode.value);
  const isShellLink = resolvedFolder.ok && resolvedFolder.value === target;
  if (isShellLink || target === folder) return [target];
  return [folder, target];
}

/** The path of `zambil` on the `PATH`, the folders of `PATH` in order, and how the folders reach the disk. */
export interface StableProgramPathOptions {
  searchPath: string[];
  files?: NodeFoldersFiles;
}

/**
 * The path of `zambil` for the hooks. With fnm, the folder on the `PATH` lives only as long as one
 * shell, and `npm install -g` puts `zambil` next to `node` there. Then the path goes through the
 * folder that the link points to, the same as for `node`.
 */
export async function stableProgramPath(
  program: string,
  options: StableProgramPathOptions,
): Promise<string> {
  const files = options.files ?? unsafeDiskNodeFiles;
  const node = findOnPath("node", {
    searchPath: options.searchPath,
    isExecutable: files.isExecutable,
  });
  if (node === undefined || dirname(node) !== dirname(program)) return program;
  const [folder, ...others] = await nodeFolders(options);
  const isShellFolder = folder !== undefined && folder !== dirname(node) && others.length === 0;
  return isShellFolder ? join(folder, basename(program)) : program;
}
