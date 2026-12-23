import { left, right } from "../either.ts";
import type { Either } from "../either.ts";
import type {
  FolderEntry,
  FolderState,
  RepoFiles,
  WriteNoteFileOptions,
} from "./repo-file-access.ts";

/** The time of every file in a memory repo, far enough in the past that the note cache treats it as settled. */
const settledMs = Date.UTC(2020, 0, 1);

/** A folder entry that is a file or a folder, with the name it has in its parent. */
interface Child {
  name: string;
  folder: boolean;
}

function missing(path: string): Either<Error & { code: string }, never> {
  return left(
    Object.assign(new Error(`ENOENT: no such file or folder, ${path}`), { code: "ENOENT" }),
  );
}

/**
 * An in-memory repo for tests: `files` maps each path, relative to `root`, to its text. Folders are
 * implied by the file paths. Writes change the map, so a later read sees them. Nothing touches the disk.
 * The note cache stays off for a memory repo, because the parser's own source files are not in it.
 */
export function memoryRepoFiles(root: string, files: Record<string, string>): RepoFiles {
  const texts = new Map(Object.entries(files));

  // A path under root is its key, relative to root. Any other path, such as a cache folder, is its own key.
  function keyOf(path: string): string {
    if (path === root) return "";
    return path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path;
  }

  function childrenOf(path: string): Either<Error & { code: string }, Child[]> {
    if (path !== root && !path.startsWith(`${root}/`)) return missing(path);
    const key = keyOf(path);
    if (texts.has(key)) {
      return left(Object.assign(new Error(`ENOTDIR: not a folder, ${path}`), { code: "ENOTDIR" }));
    }
    const prefix = key === "" ? "" : `${key}/`;
    const children = new Map<string, boolean>();
    for (const file of texts.keys()) {
      // Keys outside root start with "/", so they are not children of the root.
      if (!file.startsWith(prefix) || file.startsWith("/")) continue;
      const [name, ...below] = file.slice(prefix.length).split("/");
      if (name !== undefined) children.set(name, below.length > 0);
    }
    if (children.size === 0 && key !== "") return missing(path);
    return right([...children].map(([name, folder]) => ({ name, folder })));
  }

  function readFolder(path: string): Either<unknown, FolderEntry[]> {
    const children = childrenOf(path);
    if (!children.ok) return children;
    return right(
      children.value.map((child) => ({
        name: child.name,
        isFile: () => !child.folder,
        isDirectory: () => child.folder,
      })),
    );
  }

  // A folder is the root or any folder implied by a file path. A memory repo has no links.
  function folderState(path: string): FolderState {
    const key = keyOf(path);
    if (texts.has(key)) return "other";
    if (childrenOf(path).ok) return "folder";
    return "missing";
  }

  function writeNote(path: string, options: WriteNoteFileOptions): Either<unknown, true> {
    const key = keyOf(path);
    if (options.mode === "create" && texts.has(key)) {
      return left(
        Object.assign(new Error(`EEXIST: file already exists, open '${path}'`), { code: "EEXIST" }),
      );
    }
    texts.set(key, options.text);
    return right(true);
  }

  function removeFile(path: string): Either<unknown, true> {
    const key = keyOf(path);
    if (!texts.has(key)) {
      return left(
        Object.assign(new Error(`ENOENT: no such file or directory, unlink '${path}'`), {
          code: "ENOENT",
        }),
      );
    }
    texts.delete(key);
    return right(true);
  }

  return {
    readFolder,
    isFile: (path) => texts.has(keyOf(path)),
    // A memory repo holds strings, which have no bad bytes.
    isUtf8File: () => true,
    folderState,
    writeNote,
    removeFile,
    io: {
      readText(path) {
        const text = texts.get(keyOf(path));
        return text === undefined ? missing(path) : right(text);
      },
      listFolder(path) {
        const children = childrenOf(path);
        if (!children.ok) return children;
        return right(children.value.map((child) => child.name));
      },
      stat(path) {
        const text = texts.get(keyOf(path));
        if (text === undefined) return missing(path);
        return right({ size: Buffer.byteLength(text), mtimeMs: settledMs, ctimeMs: settledMs });
      },
      writeText(...[path, text]: [string, string]) {
        texts.set(keyOf(path), text);
        return right(undefined);
      },
    },
  };
}
