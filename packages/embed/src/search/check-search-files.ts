import { cacheFolder } from "../model/cache-folder.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { dirname } from "node:path";
import { listSearchTexts } from "../index/index-notes.ts";
import type { NoteIndex } from "../index/parse-note-index.ts";
import { modelFilePath } from "../model/fetch-model.ts";
import { modelKeyOf } from "../model/embedding-model.ts";
import { noteIndexPath } from "../index/note-index-file.ts";
import type { ReadNoteIndexOptions } from "../index/note-index-file.ts";
import { readNoteIndex } from "../index/note-index-file.ts";
import { searchModel } from "../model/search-model.ts";
import { stat } from "node:fs/promises";
import type { UserEnvironment } from "@zambil/core/locate-repo";

/** `ready`: each file of the search model is in the cache with its pinned size. */
export type ModelState = "ready" | "missing";

/** The state of the model and of the index of one repo, where they are, and how many search texts the index lacks. */
export interface SearchFiles {
  model: ModelState;
  modelFolder: string;
  indexPath: string;
  texts: number;
  unindexed: number;
}

/** The disk that the check reads: the size of a file, `undefined` when there is none, and the index of a repo. */
export interface SearchFilesDisk {
  fileSize(path: string): Promise<number | undefined>;
  readIndex(root: string, options: ReadNoteIndexOptions): NoteIndex;
}

/** The size of a file on the real disk, `undefined` when it cannot be read. */
function unsafeFileSize(path: string): Promise<number | undefined> {
  return stat(path).then(
    (stats) => stats.size,
    () => undefined,
  );
}

const unsafeSearchFilesDisk: SearchFilesDisk = {
  fileSize: unsafeFileSize,
  readIndex: readNoteIndex,
};

/** Where the cache folder is, and the disk to read. The disk defaults to the real one. */
export interface CheckSearchFilesOptions {
  environment: UserEnvironment;
  disk?: SearchFilesDisk;
}

/**
 * Whether each file of the search model is in the cache with its pinned size. It reads two file
 * sizes, so a hook can call it. A file that it cannot read counts as missing.
 */
export async function checkModel(options: CheckSearchFilesOptions): Promise<ModelState> {
  const folder = cacheFolder(options.environment);
  const disk = options.disk ?? unsafeSearchFilesDisk;
  const files = [searchModel.weights, searchModel.vocabulary];
  const sizes = await Promise.all(
    files.map((file) => disk.fileSize(modelFilePath(searchModel, { file, cacheFolder: folder }))),
  );
  const isReady = files.every((file, position) => sizes[position] === file.bytes);
  return isReady ? "ready" : "missing";
}

/**
 * Whether similar notes can work: the model is in the cache, and how many search texts
 * the index lacks. It reads two file sizes and the index, and never loads the model.
 */
export async function checkSearchFiles(
  repo: ConfigurationRepo,
  options: CheckSearchFilesOptions,
): Promise<SearchFiles> {
  const folder = cacheFolder(options.environment);
  const disk = options.disk ?? unsafeSearchFilesDisk;
  const model = await checkModel(options);
  const weights = modelFilePath(searchModel, { file: searchModel.weights, cacheFolder: folder });
  const modelKey = modelKeyOf(searchModel);
  const index = disk.readIndex(repo.root, { cacheFolder: folder, modelKey });
  const texts = listSearchTexts(repo);
  const unindexed = texts.filter((text) => !index.vectors.has(text));
  return {
    model,
    modelFolder: dirname(weights),
    indexPath: noteIndexPath(repo.root, { cacheFolder: folder }),
    texts: texts.length,
    unindexed: unindexed.length,
  };
}
