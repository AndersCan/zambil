import { basename, dirname, join, resolve } from "node:path";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import type { Stats } from "node:fs";
import { remoteIdOfConfig } from "./remote-id.ts";

/**
 * Where an agent works: its folder, the names of the project there (the git repo and the folder), and
 * the home folder that `~/` in a note's `paths` stands for.
 */
export interface ProjectPlace {
  folder: string;
  projects: string[];
  home: string;
}

/** The disk actions that find a project place. Each throws when the path cannot be read, except `lstat`, which returns `undefined` when there is no entry. */
export interface ProjectPlaceFiles {
  lstat(path: string): { isDirectory(): boolean } | undefined;
  readText(path: string): string;
  realpath(path: string): string;
}

/** The home folder that `~/` stands for, and optionally the disk actions that find the place. */
export interface FindProjectPlaceOptions {
  home: string;
  /** The disk actions. Defaults to the real file system, so a test can pass an in-memory fake. */
  files?: ProjectPlaceFiles;
}

type GitEntry = "folder" | "file" | "none";

function unsafeLstat(path: string): Stats | undefined {
  return lstatSync(path, { throwIfNoEntry: false });
}

function unsafeReadText(path: string): string {
  return readFileSync(path, "utf8");
}

function unsafeRealpath(path: string): string {
  return realpathSync(path);
}

/** The real file system, for the disk actions that find a project place. */
export const unsafeDiskProjectPlaceFiles: ProjectPlaceFiles = {
  lstat: unsafeLstat,
  readText: unsafeReadText,
  realpath: unsafeRealpath,
};

/** A `.git` entry that cannot be read counts as none, so the search goes on upward. */
function gitEntry(path: string, files: ProjectPlaceFiles): GitEntry {
  let info: { isDirectory(): boolean } | undefined;
  try {
    info = files.lstat(path);
  } catch {
    return "none";
  }
  if (info === undefined) return "none";
  return info.isDirectory() ? "folder" : "file";
}

function readText(path: string, files: ProjectPlaceFiles): string {
  try {
    return files.readText(path);
  } catch {
    return "";
  }
}

/** The path with each link resolved, as the agent tool reports its folder, or the path as it is when it does not exist. */
export function realPath(path: string): string {
  try {
    return unsafeRealpath(path);
  } catch {
    return resolve(path);
  }
}

const gitDirLine = /^gitdir:\s*(?<dir>.+?)\s*$/m;

/**
 * The git folder that holds the config of the repo. A worktree or a submodule has a `.git` file that
 * names its own git folder, and a worktree's git folder names the main one in `commondir`.
 */
function commonGitDir(root: string, files: ProjectPlaceFiles): string | undefined {
  const dotGit = join(root, ".git");
  if (gitEntry(dotGit, files) === "folder") return dotGit;
  const dir = gitDirLine.exec(readText(dotGit, files))?.groups?.dir;
  if (dir === undefined) return undefined;
  const gitDir = resolve(root, dir);
  const common = readText(join(gitDir, "commondir"), files).trim();
  return common === "" ? gitDir : resolve(gitDir, common);
}

/** The repo's ID from its remote, `owner/name`, so a note names the repo the same in every clone. */
function repoRemoteId(root: string, files: ProjectPlaceFiles): string | undefined {
  const gitDir = commonGitDir(root, files);
  if (gitDir === undefined) return undefined;
  return remoteIdOfConfig(readText(join(gitDir, "config"), files));
}

const worktreeGitDir = /^gitdir:\s*(?<store>.+)\/worktrees\/[^/]+\s*$/m;

/** The repo name of a git folder: `webshop/.git`, `webshop/.bare` or `webshop.git` all name `webshop`. */
function storeName(store: string): string {
  const name = basename(store);
  if (name.startsWith(".")) return basename(dirname(store));
  return name.replace(/\.git$/, "");
}

/** A worktree has a `.git` file that points into the git folder of the main clone, which names the repo. */
function repoName(root: string, files: ProjectPlaceFiles): string {
  if (gitEntry(join(root, ".git"), files) !== "file") return basename(root);
  const text = readText(join(root, ".git"), files);
  const store = worktreeGitDir.exec(text)?.groups?.store;
  return store === undefined ? basename(root) : storeName(resolve(root, store));
}

function findRepoRoot(folder: string, files: ProjectPlaceFiles): string | undefined {
  let current = folder;
  while (gitEntry(join(current, ".git"), files) === "none") {
    const parent = dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
  return current;
}

/** The folder with each link resolved, or the path as it is when it cannot be resolved. */
function placeFolder(folder: string, files: ProjectPlaceFiles): string {
  try {
    return files.realpath(folder);
  } catch {
    return resolve(folder);
  }
}

/** In a repo: the repo's remote ID, if it has one, then the names of the repo and of its root folder. */
function repoNames(root: string, files: ProjectPlaceFiles): string[] {
  const names = [repoName(root, files), basename(root)];
  const id = repoRemoteId(root, files);
  return id === undefined ? names : [id, ...names];
}

/**
 * The place of a folder. It looks up the folders above it for a `.git` entry, a few `lstat` calls, so
 * that a note for a repo applies in each folder of that repo. In a repo, the names are its remote ID
 * (`owner/name`), the repo's name and its root folder's, so they are the same at any depth and in
 * every clone and worktree. Outside a repo, the name is that of the folder.
 */
export function findProjectPlace(folder: string, options: FindProjectPlaceOptions): ProjectPlace {
  const files = options.files ?? unsafeDiskProjectPlaceFiles;
  const full = placeFolder(folder, files);
  const root = findRepoRoot(full, files);
  const names = root === undefined ? [basename(full)] : repoNames(root, files);
  return { folder: full, projects: [...new Set(names)], home: options.home };
}
