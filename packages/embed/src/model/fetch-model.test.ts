import { describe, expect, test } from "vite-plus/test";
import {
  fetchModel,
  type ModelDisk,
  type RenameOptions,
  type WriteFileOptions,
} from "./fetch-model.ts";
import { join } from "node:path";
import { searchModel } from "./search-model.ts";

/** An in-memory disk: a map from path to the bytes of each file. */
function fakeDisk(): ModelDisk & { files: Map<string, Uint8Array> } {
  const files = new Map<string, Uint8Array>();
  return {
    files,
    fileSize: (path) => files.get(path)?.byteLength,
    makeFolder: () => Promise.resolve(undefined),
    writeFile: (path: string, options: WriteFileOptions) => {
      files.set(path, options.bytes);
      return Promise.resolve(undefined);
    },
    rename: (from: string, options: RenameOptions) => {
      const bytes = files.get(from);
      if (bytes === undefined) return Promise.reject(new Error(`no file ${from}`));
      files.delete(from);
      files.set(options.target, bytes);
      return Promise.resolve(undefined);
    },
    remove: (path: string) => {
      files.delete(path);
      return Promise.resolve(undefined);
    },
  };
}

describe("fetchModel", () => {
  test("with download never, a model that is not in the cache is an error and nothing is fetched", async () => {
    const cacheFolder = "/zambil-cache";
    const disk = fakeDisk();
    const reports: string[] = [];
    const fetched = await fetchModel(searchModel, {
      cacheFolder,
      report: (message) => reports.push(message),
      download: "never",
      disk,
    });
    const folder = join(cacheFolder, "models", searchModel.id, searchModel.revision);
    expect({ fetched, reports, files: [...disk.files.keys()] }).toEqual({
      fetched: {
        ok: false,
        error: `the model Xenova/multi-qa-MiniLM-L6-cos-v1 is missing or incomplete in ${folder}`,
      },
      reports: [],
      files: [],
    });
  });

  test("when a downloaded file cannot be written, the error names the file and nothing is left in the cache", async () => {
    const abc = new Uint8Array([97, 98, 99]);
    const sha256 = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
    const file = { path: "model.onnx", bytes: 3, sha256 };
    const model = { ...searchModel, weights: file, vocabulary: file };
    const disk = { ...fakeDisk(), writeFile: () => Promise.reject(new Error("disk full")) };
    const fetched = await fetchModel(model, {
      cacheFolder: "/zambil-cache",
      report: () => undefined,
      download: "allow",
      disk,
      fetchUrl: () => Promise.resolve(new Response(abc)),
    });
    const target = join("/zambil-cache", "models", model.id, model.revision, "model.onnx");
    expect({ fetched, files: [...disk.files.keys()] }).toEqual({
      fetched: { ok: false, error: `cannot write ${target}: disk full` },
      files: [],
    });
  });
});

describe("fetchModel errors", () => {
  test("when a file cannot be written and its partial copy cannot be removed, the error still names the write", async () => {
    const abc = new Uint8Array([97, 98, 99]);
    const sha256 = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
    const file = { path: "model.onnx", bytes: 3, sha256 };
    const model = { ...searchModel, weights: file, vocabulary: file };
    const disk = {
      ...fakeDisk(),
      rename: () => Promise.reject(new Error("disk full")),
      remove: () => Promise.reject(new Error("EPERM: not permitted")),
    };
    const fetched = await fetchModel(model, {
      cacheFolder: "/zambil-cache",
      report: () => undefined,
      download: "allow",
      disk,
      fetchUrl: () => Promise.resolve(new Response(abc)),
    });
    const target = join("/zambil-cache", "models", model.id, model.revision, "model.onnx");
    expect(fetched).toEqual({ ok: false, error: `cannot write ${target}: disk full` });
  });
});
