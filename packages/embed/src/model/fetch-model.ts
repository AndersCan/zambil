import { basename, dirname, join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import type { EmbeddingModel, ModelFile } from "./embedding-model.ts";
import { left, right, wrap } from "@zambil/core/either";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import type { Either } from "@zambil/core/either";
import { statSync } from "node:fs";

/** The local paths of a model's files, after they are in the cache and verified. */
export interface ModelPaths {
  weights: string;
  vocabulary: string;
}

/** `never`: a file that is not in the cache is an error, so that an agent hook never waits for a download. */
export type ModelDownload = "allow" | "never";

/** The bytes to write to a file. */
export interface WriteFileOptions {
  bytes: Uint8Array;
}

/** The new path of a file that is renamed. */
export interface RenameOptions {
  target: string;
}

/** The files that a model fetch reads and writes in the cache. */
export interface ModelDisk {
  fileSize(path: string): number | undefined;
  makeFolder(path: string): Promise<unknown>;
  writeFile(path: string, options: WriteFileOptions): Promise<unknown>;
  rename(from: string, options: RenameOptions): Promise<unknown>;
  remove(path: string): Promise<unknown>;
}

const unsafeDiskModel: ModelDisk = {
  fileSize: (path) => statSync(path, { throwIfNoEntry: false })?.size,
  makeFolder: (path) => mkdir(path, { recursive: true }),
  writeFile: (path: string, options: WriteFileOptions) => writeFile(path, options.bytes),
  rename: (from: string, options: RenameOptions) => rename(from, options.target),
  remove: (path) => rm(path, { force: true }),
};

/** The signal that stops a download that takes too long. */
export interface FetchUrlOptions {
  signal: AbortSignal;
}

/** Fetches a URL over the network. */
export type FetchUrl = (url: string, options: FetchUrlOptions) => Promise<Response>;

function unsafeFetchUrl(url: string, options: FetchUrlOptions): Promise<Response> {
  return fetch(url, options);
}

/** The zambil cache folder, where to tell the user that a download starts, whether to download, the disk and the network. */
export interface FetchModelOptions {
  cacheFolder: string;
  report: (message: string) => void;
  download: ModelDownload;
  disk?: ModelDisk;
  fetchUrl?: FetchUrl;
}

/** The longest time that one model file can take to download, in milliseconds. */
const downloadTimeout = 600_000;

function describe(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

/** One file of a model, and the zambil cache folder. */
export interface ModelFileOptions {
  file: ModelFile;
  cacheFolder: string;
}

/** Where a model file lives in the cache. The revision is part of the path, so a new pin never reuses an old file. */
export function modelFilePath(model: EmbeddingModel, options: ModelFileOptions): string {
  const { file, cacheFolder } = options;
  return join(cacheFolder, "models", model.id, model.revision, basename(file.path));
}

interface DownloadOptions {
  file: ModelFile;
  target: string;
  disk: ModelDisk;
  fetchUrl: FetchUrl;
}

async function download(
  model: EmbeddingModel,
  options: DownloadOptions,
): Promise<Either<string, string>> {
  const { file, target, disk, fetchUrl } = options;
  const url = `https://huggingface.co/${model.repository}/resolve/${model.revision}/${file.path}`;
  const response = await wrap(fetchUrl(url, { signal: AbortSignal.timeout(downloadTimeout) }));
  if (!response.ok) {
    const reason = describe(response.error);
    return left(
      `cannot download ${url}: ${reason}. Check the connection to huggingface.co and run the command again.`,
    );
  }
  if (!response.value.ok) return left(`cannot download ${url}: HTTP ${response.value.status}`);
  const body = await wrap(response.value.arrayBuffer());
  if (!body.ok) return left(`cannot download ${url}: ${describe(body.error)}`);
  const bytes = new Uint8Array(body.value);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const matches = bytes.byteLength === file.bytes && sha256 === file.sha256;
  if (!matches) {
    return left(
      `${url} has ${bytes.byteLength} bytes with SHA-256 ${sha256}, not ${file.bytes} bytes with ${file.sha256}`,
    );
  }
  const partial = `${target}.${randomUUID()}.partial`;
  const written = await wrap(
    disk.makeFolder(dirname(target)).then(() => disk.writeFile(partial, { bytes })),
  );
  const moved = written.ok ? await wrap(disk.rename(partial, { target })) : written;
  if (!moved.ok) {
    await wrap(disk.remove(partial));
    return left(`cannot write ${target}: ${describe(moved.error)}`);
  }
  return right(target);
}

function formatSize(bytes: number): string {
  if (bytes < 1_000_000) return `${Math.ceil(bytes / 1000)} kB`;
  const megabytes = Math.round(bytes / 1_000_000);
  return `${megabytes} MB`;
}

/**
 * Returns the model's files from the cache, and downloads each missing one first, unless `download`
 * is `never`. A download is checked against the pinned size and SHA-256 before it gets its final
 * name, so a file in the cache is always complete.
 */
export async function fetchModel(
  model: EmbeddingModel,
  options: FetchModelOptions,
): Promise<Either<string, ModelPaths>> {
  const { cacheFolder } = options;
  const disk = options.disk ?? unsafeDiskModel;
  const fetchUrl = options.fetchUrl ?? unsafeFetchUrl;
  const files = [model.weights, model.vocabulary];
  const missing = files.filter(
    (file) => disk.fileSize(modelFilePath(model, { file, cacheFolder })) !== file.bytes,
  );
  const folder = dirname(modelFilePath(model, { file: model.weights, cacheFolder }));
  if (missing.length > 0 && options.download === "never") {
    return left(`the model ${model.repository} is missing or incomplete in ${folder}`);
  }
  if (missing.length > 0) {
    let bytes = 0;
    for (const file of missing) bytes += file.bytes;
    options.report(`Downloading the model ${model.repository} (${formatSize(bytes)}) to ${folder}`);
  }
  const downloads = await Promise.all(
    missing.map((file) =>
      download(model, {
        file,
        target: modelFilePath(model, { file, cacheFolder }),
        disk,
        fetchUrl,
      }),
    ),
  );
  for (const downloaded of downloads) {
    if (!downloaded.ok) return downloaded;
  }
  return right({
    weights: modelFilePath(model, { file: model.weights, cacheFolder }),
    vocabulary: modelFilePath(model, { file: model.vocabulary, cacheFolder }),
  });
}
