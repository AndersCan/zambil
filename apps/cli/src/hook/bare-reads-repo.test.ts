import { describe, expect, test } from "vite-plus/test";
import { bareReadsRepo } from "./bare-reads-repo.ts";

const root = "/notes/shop";

describe("bareReadsRepo", () => {
  test("is true when ZAMBIL_REPO names the root", () => {
    const environment = { home: "/home/ada", workingFolder: "/", repo: root };
    expect(bareReadsRepo(root, environment)).toBe(true);
  });

  test("is false when ZAMBIL_REPO names another folder", () => {
    const environment = { home: "/home/ada", workingFolder: "/", repo: "/notes/other" };
    expect(bareReadsRepo(root, environment)).toBe(false);
  });

  test("is true for an absolute, or a home-relative, ZAMBIL_REPO that names the root", () => {
    const home = "/home/ada";
    const homeRoot = "/home/ada/notes";
    const results = [
      bareReadsRepo(root, { home, workingFolder: "/", repo: root }),
      bareReadsRepo(homeRoot, { home, workingFolder: "/", repo: "~/notes" }),
      bareReadsRepo(homeRoot, { home, workingFolder: "/", repo: "~" }),
    ];
    expect(results).toEqual([true, true, false]);
  });

  test("is false for a relative ZAMBIL_REPO, because the agent can run in another folder", () => {
    const environment = { home: "/home/ada", workingFolder: "/notes-parent", repo: "notes" };
    expect(bareReadsRepo("/notes-parent/notes", environment)).toBe(false);
  });

  test("is false when nothing configures a repo", () => {
    // A config home that holds no file, so the user config file is absent.
    const configHome = "/nonexistent-zambil-config-home";
    const environment = { home: "/home/ada", workingFolder: "/", configHome };
    expect(bareReadsRepo(root, environment)).toBe(false);
  });
});
