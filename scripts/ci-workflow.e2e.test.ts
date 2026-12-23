import { afterAll, expect, test } from "vite-plus/test";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, matchesGlob } from "node:path";
import { load } from "js-yaml";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function stepsOf(job: unknown): Record<string, unknown>[] {
  if (!isRecord(job) || !Array.isArray(job.steps)) return [];
  return job.steps.filter(isRecord);
}

const workflow: unknown = load(
  readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8"),
);
const triggers = isRecord(workflow) && isRecord(workflow.on) ? workflow.on : {};
const bumpJob = isRecord(workflow) && isRecord(workflow.jobs) ? workflow.jobs.bump : undefined;
const bumpStep = stepsOf(bumpJob).find((step) => step.name === "Check for a bump file");
const script = typeof bumpStep?.run === "string" ? bumpStep.run : "";
if (script === "") throw new Error("The bump job has no check script");

const dirs: string[] = [];

afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

function git(dir: string, ...args: string[]): string {
  const result = spawnSync("git", args, {
    cwd: dir,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "test",
      GIT_AUTHOR_EMAIL: "test@example.invalid",
      GIT_COMMITTER_NAME: "test",
      GIT_COMMITTER_EMAIL: "test@example.invalid",
    },
  });
  if (result.status !== 0) throw new Error(result.stderr);
  return result.stdout.trim();
}

interface WritePackageOptions {
  version: string;
  /** Adds a runtime dependency, a change to the package beyond its version. */
  addsDependency?: boolean;
}

function writePackage(dir: string, options: WritePackageOptions): void {
  mkdirSync(join(dir, "apps/cli/src"), { recursive: true });
  const dependency = options.addsDependency ? `,\n  "dependencies": { "left-pad": "1.3.0" }` : "";
  const text = `{\n  "version": "${options.version}"${dependency}\n}\n`;
  writeFileSync(join(dir, "apps/cli/package.json"), text);
}

interface PullRequestRepoOptions {
  forkVersion: string;
  mainVersion: string;
  prVersion: string;
  prDeletesBumpFile: boolean;
  /** Adds a second bump file on the fork that the pull request leaves in place. */
  forkHasOtherBumpFile?: boolean;
  /** Adds the version's section to the changelog, as `bumpy version` does. */
  prAddsChangelogSection?: boolean;
  /** Edits the source file on the pull request. A release pull request edits none. Defaults to true. */
  prEditsSource?: boolean;
  /** Adds a runtime dependency to apps/cli/package.json on the pull request. */
  prAddsDependency?: boolean;
}

interface PullRequestRepo {
  dir: string;
  baseSha: string;
  headSha: string;
}

/**
 * A main branch whose tip is at `mainVersion`, and a pull request forked before that tip.
 * The pull request sets `prVersion`, edits a source file, and optionally deletes its bump file.
 */
function repoWithPullRequest(options: PullRequestRepoOptions): PullRequestRepo {
  const dir = mkdtempSync(join(tmpdir(), "ci-repo-"));
  dirs.push(dir);
  git(dir, "init", "-q", "-b", "main");
  writePackage(dir, { version: options.forkVersion });
  writeFileSync(join(dir, "apps/cli/src/cli.ts"), "export const v = 1;\n");
  writeFileSync(join(dir, "apps/cli/CHANGELOG.md"), "# Changelog\n");
  mkdirSync(join(dir, ".bumpy"), { recursive: true });
  writeFileSync(join(dir, ".bumpy/feature.md"), '---\n"zambil": patch\n---\n\nA change.\n');
  if (options.forkHasOtherBumpFile) {
    writeFileSync(join(dir, ".bumpy/other.md"), '---\n"zambil": patch\n---\n\nAnother change.\n');
  }
  git(dir, "add", ".");
  git(dir, "commit", "-q", "-m", "Fork point");

  git(dir, "checkout", "-q", "-b", "pr");
  writePackage(dir, {
    version: options.prVersion,
    addsDependency: options.prAddsDependency ?? false,
  });
  if (options.prEditsSource ?? true) {
    writeFileSync(join(dir, "apps/cli/src/cli.ts"), "export const v = 2;\n");
  }
  if (options.prAddsChangelogSection) {
    writeFileSync(
      join(dir, "apps/cli/CHANGELOG.md"),
      `# Changelog\n\n## ${options.prVersion}\n\n- _(patch)_ A change.\n`,
    );
  }
  if (options.prDeletesBumpFile) git(dir, "rm", "-q", ".bumpy/feature.md");
  git(dir, "add", ".");
  git(dir, "commit", "-q", "-m", "Pull request");
  const headSha = git(dir, "rev-parse", "HEAD");

  git(dir, "checkout", "-q", "main");
  writePackage(dir, { version: options.mainVersion });
  writeFileSync(join(dir, "README.md"), "Main moves on.\n");
  git(dir, "add", ".");
  git(dir, "commit", "-q", "-m", "Main moves on");
  const baseSha = git(dir, "rev-parse", "HEAD");

  git(dir, "checkout", "-q", "pr");
  return { dir, baseSha, headSha };
}

/** Runs the bump check with a stub `pnpm` that logs its calls and exits with `STUB_BUMPY_RC`. */
interface RunBumpCheckOptions {
  bumpyExitCode: number;
}

function runBumpCheck(
  repo: PullRequestRepo,
  options: RunBumpCheckOptions,
): { status: number; bumpyRan: boolean } {
  const bin = mkdtempSync(join(tmpdir(), "ci-bin-"));
  dirs.push(bin);
  const stub = join(bin, "pnpm");
  writeFileSync(
    stub,
    ["#!/bin/sh", 'echo "$@" >> "$PNPM_LOG"', 'exit "$STUB_BUMPY_RC"', ""].join("\n"),
  );
  chmodSync(stub, 0o755);
  const log = join(bin, "pnpm.log");
  const result = spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", script], {
    cwd: repo.dir,
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      PNPM_LOG: log,
      STUB_BUMPY_RC: String(options.bumpyExitCode),
      BASE_SHA: repo.baseSha,
      HEAD_SHA: repo.headSha,
      BASE_REF: "main",
    },
  });
  return { status: result.status ?? 1, bumpyRan: existsSync(log) };
}

test("a pull request that keeps the version runs the bump check even when main has a newer version", () => {
  const repo = repoWithPullRequest({
    forkVersion: "0.2.0",
    mainVersion: "0.3.0",
    prVersion: "0.2.0",
    prDeletesBumpFile: false,
  });
  const result = runBumpCheck(repo, { bumpyExitCode: 1 });
  expect(result).toEqual({ status: 1, bumpyRan: true });
});

test("a pull request that changes the version without deleting bump files runs the bump check", () => {
  const repo = repoWithPullRequest({
    forkVersion: "0.2.0",
    mainVersion: "0.2.0",
    prVersion: "0.1.0",
    prDeletesBumpFile: false,
  });
  const result = runBumpCheck(repo, { bumpyExitCode: 1 });
  expect(result).toEqual({ status: 1, bumpyRan: true });
});

test("a pull request that changes the version and deletes its bump file but adds no changelog section runs the bump check", () => {
  const repo = repoWithPullRequest({
    forkVersion: "0.2.0",
    mainVersion: "0.2.0",
    prVersion: "0.2.1",
    prDeletesBumpFile: true,
  });
  const result = runBumpCheck(repo, { bumpyExitCode: 1 });
  expect(result).toEqual({ status: 1, bumpyRan: true });
});

test("a release pull request that changes the version, adds the changelog section and deletes bump files passes without the bump check", () => {
  const repo = repoWithPullRequest({
    forkVersion: "0.2.0",
    mainVersion: "0.2.0",
    prVersion: "0.3.0",
    prDeletesBumpFile: true,
    prAddsChangelogSection: true,
    prEditsSource: false,
  });
  const result = runBumpCheck(repo, { bumpyExitCode: 1 });
  expect(result).toEqual({ status: 0, bumpyRan: false });
});

test("a release pull request that also changes apps/cli source with no bump file fails without the bump check", () => {
  const repo = repoWithPullRequest({
    forkVersion: "0.2.0",
    mainVersion: "0.2.0",
    prVersion: "0.3.0",
    prDeletesBumpFile: true,
    prAddsChangelogSection: true,
  });
  const result = runBumpCheck(repo, { bumpyExitCode: 1 });
  expect(result).toEqual({ status: 1, bumpyRan: false });
});

test("a release pull request that also adds a dependency to apps/cli/package.json fails without the bump check", () => {
  const repo = repoWithPullRequest({
    forkVersion: "0.2.0",
    mainVersion: "0.2.0",
    prVersion: "0.3.0",
    prDeletesBumpFile: true,
    prAddsChangelogSection: true,
    prEditsSource: false,
    prAddsDependency: true,
  });
  const result = runBumpCheck(repo, { bumpyExitCode: 1 });
  expect(result).toEqual({ status: 1, bumpyRan: false });
});

test("a pull request that changes the version but deletes only one of two bump files runs the bump check", () => {
  const repo = repoWithPullRequest({
    forkVersion: "0.2.0",
    mainVersion: "0.2.0",
    prVersion: "0.3.0",
    prDeletesBumpFile: true,
    forkHasOtherBumpFile: true,
  });
  const result = runBumpCheck(repo, { bumpyExitCode: 1 });
  expect(result).toEqual({ status: 1, bumpyRan: true });
});

interface PathsOf {
  event: "push" | "pull_request";
}

/** Whether a change to only `file` starts the workflow: the last pattern that matches decides, as GitHub documents. */
function startsFor(file: string, options: PathsOf): boolean {
  const trigger = triggers[options.event];
  const patterns = isRecord(trigger) && Array.isArray(trigger.paths) ? trigger.paths : [];
  let starts = false;
  for (const pattern of patterns.map(String)) {
    const isExcluded = pattern.startsWith("!");
    const glob = isExcluded ? pattern.slice(1) : pattern;
    if (matchesGlob(file, glob)) starts = !isExcluded;
  }
  return starts;
}

const startsRun = [
  ".bumpy/README.md",
  "AGENTS.md",
  "README.md",
  "apps/cli/README.md",
  "apps/cli/src/main.ts",
  "apps/docs/src/content/docs/guides/update-and-uninstall.md",
  "apps/docs/src/content/docs/quick-start.md",
  "packages/core/fixtures/sample-repo/cache/today.md",
  "packages/embed/fixtures/prose-repo/coding/for-loops.md",
];
const startsNoRun = ["docs/cli.md", "vision.md", "apps/docs/src/content/docs/reference/notes.md"];

test.each(["push", "pull_request"] as const)(
  "a %s that changes only a Markdown file that a test reads starts the workflow, and one that changes only another page does not",
  (event) => {
    expect(startsRun.filter((file) => !startsFor(file, { event }))).toEqual([]);
    expect(startsNoRun.filter((file) => startsFor(file, { event }))).toEqual([]);
  },
);
