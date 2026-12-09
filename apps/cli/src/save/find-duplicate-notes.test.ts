import { describe, expect, test } from "vite-plus/test";
import {
  findDuplicateNotes,
  openDuplicateSearch,
  realDuplicateSearchPorts,
} from "./find-duplicate-notes.ts";
import { homedir, tmpdir } from "node:os";
import { left, right } from "@zambil/core/either";
import { mkdir, mkdtemp, symlink } from "node:fs/promises";
import type { NoteScore } from "@zambil/embed/score-notes";
import type { NoteSearch, NoteSearchOptions } from "@zambil/embed/open-note-search";
import type { CliConfig } from "../config.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { DuplicateSearchPorts } from "./find-duplicate-notes.ts";
import { join } from "node:path";
import type { Note } from "@zambil/core/note";

interface PortOptions {
  model?: "ready" | "missing";
  unindexed?: number;
  opens?: boolean;
  index?: NoteSearch["index"];
  matches?: NoteScore[];
  searchCalls?: NoteSearchOptions[];
}

/** Ports whose model state, index and search are handwritten fakes. */
function fakePorts(options: PortOptions): DuplicateSearchPorts {
  function search(_repo: ConfigurationRepo, searchOptions: NoteSearchOptions) {
    options.searchCalls?.push(searchOptions);
    return Promise.resolve(right({ matches: options.matches ?? [], unindexed: 0, skipped: 0 }));
  }
  function defaultIndex() {
    return Promise.resolve(right({ path: "/repo", texts: 0, embedded: 0 }));
  }
  const noteSearch: NoteSearch = { search, index: options.index ?? defaultIndex };
  return {
    checkFiles: () =>
      Promise.resolve({
        model: options.model ?? "ready",
        modelFolder: "/cache/models",
        indexPath: "/cache/index",
        texts: 2,
        unindexed: options.unindexed ?? 0,
      }),
    loadSearch: () =>
      Promise.resolve(options.opens === false ? left("cannot load the model") : right(noteSearch)),
  };
}

const config: CliConfig = { environment: { home: "/home/ada", workingFolder: "/" } };
const repo: ConfigurationRepo = { root: "/repo", notes: [], names: new Map(), problems: [] };
const now = new Date("2026-12-09T00:00:00Z");

function note(name: string): Note {
  return {
    kind: "note",
    name,
    path: `${name}.md`,
    description: name,
    aliases: [],
    tags: [],
    hooks: [],
    projects: [],
    paths: [],
    triggers: [],
    expiry: { kind: "never" },
    properties: {},
  };
}

describe("openDuplicateSearch", () => {
  test("returns undefined and never loads the search when the model is missing", async () => {
    let loaded = false;
    const ports = fakePorts({ model: "missing" });
    const guarded: DuplicateSearchPorts = {
      ...ports,
      loadSearch: (environment) => {
        loaded = true;
        return ports.loadSearch(environment);
      },
    };
    expect(await openDuplicateSearch({ repo, config, now }, guarded)).toBeUndefined();
    expect(loaded).toBe(false);
  });

  test("returns undefined when the search does not open", async () => {
    const search = await openDuplicateSearch({ repo, config, now }, fakePorts({ opens: false }));
    expect(search).toBeUndefined();
  });

  test("indexes the unindexed texts once, then returns the scorer", async () => {
    let indexCalls = 0;
    function index() {
      indexCalls += 1;
      return Promise.resolve(right({ path: "/repo", texts: 3, embedded: 3 }));
    }
    const search = await openDuplicateSearch(
      { repo, config, now },
      fakePorts({ unindexed: 3, index }),
    );
    expect(search).toBeTypeOf("function");
    expect(indexCalls).toBe(1);
  });

  test("returns undefined when the index throws, so no text is embedded note by note", async () => {
    function index() {
      return Promise.reject(new Error("lock is busy"));
    }
    const search = await openDuplicateSearch(
      { repo, config, now },
      fakePorts({ unindexed: 3, index }),
    );
    expect(search).toBeUndefined();
  });

  test("returns undefined when the index returns an error", async () => {
    function index() {
      return Promise.resolve(left("lock is busy"));
    }
    const search = await openDuplicateSearch(
      { repo, config, now },
      fakePorts({ unindexed: 3, index }),
    );
    expect(search).toBeUndefined();
  });

  test("keeps the matches at duplicateScore or more, best first, and never embeds while it scores", async () => {
    const searchCalls: NoteSearchOptions[] = [];
    const matched = { kind: "description" as const, text: "" };
    const matches = [
      { note: note("ship"), score: 0.95, matched },
      { note: note("release"), score: 0.8, matched },
      { note: note("logs"), score: 0.79, matched },
    ];
    const search = await openDuplicateSearch(
      { repo, config, now },
      fakePorts({ matches, searchCalls }),
    );
    if (search === undefined) throw new Error("expected a search");
    const found = await search("Deploy.", { repo });
    expect(found.map((match) => match.note.name)).toEqual(["ship", "release"]);
    expect(searchCalls).toEqual([{ text: "Deploy.", now, matchNames: false, unindexedLimit: 0 }]);
  });

  test("finds nothing when the search returns an error", async () => {
    const ports = fakePorts({});
    const failing: DuplicateSearchPorts = {
      ...ports,
      loadSearch: () =>
        Promise.resolve(
          right({
            index: () => Promise.resolve(left("busy")),
            search: () => Promise.resolve(left("search failed")),
          }),
        ),
    };
    const search = await openDuplicateSearch({ repo, config, now }, failing);
    if (search === undefined) throw new Error("expected a search");
    expect(await search("Deploy.", { repo })).toEqual([]);
  });
});

describe("findDuplicateNotes", () => {
  test("finds nothing when the model is not in the cache", async () => {
    const noModel: CliConfig = { environment: { home: "/home/ada-no-model", workingFolder: "/" } };
    expect(await findDuplicateNotes("Deploy.", { repo, config: noModel, now })).toEqual([]);
  });
});

describe("realDuplicateSearchPorts.loadSearch", () => {
  test("opens the search when the model is in the cache", async () => {
    const home = await mkdtemp(join(tmpdir(), "zambil-load-home-"));
    const cache = join(home, "cache", "zambil");
    await mkdir(cache, { recursive: true });
    await symlink(join(homedir(), ".cache", "zambil", "models"), join(cache, "models"));
    const opened = await realDuplicateSearchPorts.loadSearch({
      home,
      workingFolder: home,
      cacheHome: join(home, "cache"),
    });
    expect(opened.ok).toBe(true);
  });

  test("does not open the search when the model is not in the cache", async () => {
    const opened = await realDuplicateSearchPorts.loadSearch({
      home: "/home/ada-no-model",
      workingFolder: "/",
    });
    expect(opened.ok).toBe(false);
  });
});
