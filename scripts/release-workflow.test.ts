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
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

const workflow = readFileSync(new URL("../.github/workflows/release.yml", import.meta.url), "utf8");

/** The text of the job `tag`: its lines up to the next job or the end of the file. */
function tagJob(text: string): string {
  const start = text.indexOf("\n  tag:\n");
  if (start === -1) return "";
  const rest = text.slice(start + 1);
  const next = rest.slice(1).search(/\n  [a-z-]+:\n/);
  return next === -1 ? rest : rest.slice(0, next + 1);
}

const job = tagJob(workflow);

/** The shell script of the tag job's release step, dedented. */
function releaseScript(text: string): string {
  const lines = text
    .slice(text.indexOf("run: |") + "run: |".length)
    .split("\n")
    .slice(1);
  const body: string[] = [];
  for (const line of lines) {
    if (line.trim() !== "" && !line.startsWith(" ".repeat(10))) break;
    body.push(line.slice(10));
  }
  return body.join("\n");
}

const script = releaseScript(job);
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

/** A repo whose history sets zambil 0.2.0 in one commit and then changes the file again. */
function repoWithVersions(): { dir: string; settingCommit: string } {
  const dir = mkdtempSync(join(tmpdir(), "release-repo-"));
  dirs.push(dir);
  git(dir, "init", "-q", "-b", "main");
  mkdirSync(join(dir, "apps/cli"), { recursive: true });
  const pkg = join(dir, "apps/cli/package.json");
  writeFileSync(pkg, '{\n  "version": "0.1.0"\n}\n');
  git(dir, "add", ".");
  git(dir, "commit", "-q", "-m", "0.1.0");
  writeFileSync(pkg, '{\n  "version": "0.2.0"\n}\n');
  git(dir, "commit", "-q", "-am", "Set 0.2.0");
  const settingCommit = git(dir, "rev-parse", "HEAD");
  writeFileSync(pkg, '{\n  "version": "0.2.0",\n  "name": "zambil"\n}\n');
  git(dir, "commit", "-q", "-am", "Rename");
  return { dir, settingCommit };
}

/** Runs the release step with a stub `gh` that logs its calls. */
function runReleaseStep(
  repo: string,
  env: Record<string, string>,
): { status: number; stderr: string; calls: string[] } {
  const bin = mkdtempSync(join(tmpdir(), "release-bin-"));
  dirs.push(bin);
  const stub = join(bin, "gh");
  writeFileSync(
    stub,
    [
      "#!/bin/sh",
      'echo "$@" >> "$GH_LOG"',
      'case "$1 $2" in',
      '  "release view") [ "$STUB_RELEASE_EXISTS" = 1 ] ;;',
      '  "release create") [ "$STUB_CREATE_FAIL" != 1 ] ;;',
      "  *) exit 2 ;;",
      "esac",
      "",
    ].join("\n"),
  );
  chmodSync(stub, 0o755);
  const log = join(bin, "gh.log");
  const result = spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", script], {
    cwd: repo,
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      GH_LOG: log,
      GH_TOKEN: "stub",
      GITHUB_REPOSITORY: "AndersCan/zambil",
      VERSION: "0.2.0",
      ...env,
    },
  });
  const calls = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [];
  return { status: result.status ?? 1, stderr: result.stderr, calls };
}

test("the tag job runs after a publish, and also when npm already has the version", () => {
  // A failed plan, pack or publish must not tag. A skipped publish (npm has the version) must.
  const gate = /^ {4}if: (?<expression>.+)$/m.exec(job)?.groups?.expression ?? "";
  expect({ gate }).toEqual({
    gate: "always() && needs.plan.result == 'success' && (needs.publish.result == 'success' || needs.plan.outputs.publish == 'false')",
  });
});

test("the tag job has a timeout", () => {
  expect(/^ {4}timeout-minutes: (?<minutes>\d+)$/m.exec(job)?.groups?.minutes).toBe("5");
});

test("the tag job creates the release only when it does not exist yet", () => {
  const run = job.slice(job.indexOf("run:"));
  const guard = /^ {10}gh release view "v\$VERSION".*&& exit 0$/m.exec(run)?.[0] ?? "";
  const create = /^ {10}gh release create "v\$VERSION"/m.exec(run)?.[0] ?? "";
  expect({ guarded: guard !== "", created: create !== "" }).toEqual({
    guarded: true,
    created: true,
  });
  expect(run.indexOf(guard)).toBeLessThan(run.indexOf(create));
});

test("the tag job targets the commit that first set the version, not the push that runs it", () => {
  const run = job.slice(job.indexOf("run:"));
  const target = /--target "(?<target>[^"]+)"/.exec(run)?.groups?.target ?? "";
  const finder =
    /^ {10}commit=\$\(git log .*apps\/cli\/package\.json \| tail -1\)$/m.exec(run)?.[0] ?? "";
  expect({
    fullHistory: /^ {6}- name: Checkout repository$/m.test(job) && job.includes("fetch-depth: 0"),
    finder: finder !== "",
    target,
  }).toEqual({
    fullHistory: true,
    finder: true,
    target: "$commit",
  });
});

test("the release step targets the commit that first set the version", () => {
  const { dir, settingCommit } = repoWithVersions();
  const result = runReleaseStep(dir, {});
  const create = result.calls.find((call) => call.startsWith("release create v0.2.0")) ?? "";
  expect({
    status: result.status,
    target: /--target (\S+)/.exec(create)?.[1],
  }).toEqual({ status: 0, target: settingCommit });
});

test("the release step creates nothing when the release exists", () => {
  const { dir } = repoWithVersions();
  const result = runReleaseStep(dir, { STUB_RELEASE_EXISTS: "1" });
  expect({
    status: result.status,
    created: result.calls.some((call) => call.startsWith("release create")),
  }).toEqual({ status: 0, created: false });
});

test("the release step fails without creating anything when no commit sets the version", () => {
  const { dir } = repoWithVersions();
  const result = runReleaseStep(dir, { VERSION: "9.9.9" });
  expect({
    failed: result.status !== 0,
    message: result.stderr.includes("No commit sets zambil 9.9.9"),
    created: result.calls.some((call) => call.startsWith("release create")),
  }).toEqual({ failed: true, message: true, created: false });
});

test("the release step fails when GitHub refuses to create the release", () => {
  const { dir } = repoWithVersions();
  const result = runReleaseStep(dir, { STUB_CREATE_FAIL: "1" });
  expect(result.status).not.toBe(0);
});
