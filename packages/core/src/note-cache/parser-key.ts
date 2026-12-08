import { left, right } from "../either.ts";
import { createHash } from "node:crypto";
import type { Either } from "../either.ts";
import type { NoteFilesIo } from "./note-files-io.ts";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { readFolder } from "../repo/read-folder.ts";

/** The folders with the code that turns a file into a note. */
const parserFolders = ["../note/", "../properties/", "../expiry/", "../scope/"];

/** Helpers outside those folders that the note parser imports, relative to this folder. */
export const parserSharedFiles = [
  "../as-record.ts",
  "../either.ts",
  "../is-never.ts",
  "../repo/configuration-repo.ts",
  "../repo/find-note.ts",
  "../repo/index-names.ts",
];

/**
 * The folders to hash, the files in them, and the shared files. The npm package holds a bundle in
 * place of the source folders. All of its files are in one folder, so there the key covers the whole
 * bundle.
 */
function codeToHash(): { folders: string[]; extension: string; shared: string[] } {
  const isSourceTree = import.meta.url.endsWith(".ts");
  return isSourceTree
    ? { folders: parserFolders, extension: ".ts", shared: parserSharedFiles }
    : { folders: ["./"], extension: ".js", shared: [] };
}

/**
 * A hash of the code that parses a note. The note cache keeps it, so that a new version of zambil
 * that parses notes in another way does not reuse notes that the old code parsed. It reads about 20
 * small files, through the file actions it is given.
 */
export function parserKey(io: NoteFilesIo): Either<unknown, string> {
  const hash = createHash("sha256");
  const { folders, extension, shared } = codeToHash();
  for (const folder of folders) {
    const path = fileURLToPath(new URL(folder, import.meta.url));
    const entries = readFolder(path);
    if (!entries.ok) return left(entries.error);
    const names: string[] = [];
    for (const entry of entries.value) {
      const isCode = entry.name.endsWith(extension) && !entry.name.endsWith(".test.ts");
      if (isCode) names.push(entry.name);
    }
    for (const name of names.toSorted()) {
      const source = io.readText(join(path, name));
      if (!source.ok) return left(source.error);
      hash.update(name).update(source.value);
    }
  }
  for (const file of shared) {
    const source = io.readText(fileURLToPath(new URL(file, import.meta.url)));
    if (!source.ok) return left(source.error);
    hash.update(file).update(source.value);
  }
  return right(hash.digest("hex").slice(0, 16));
}
