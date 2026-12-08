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
  readFileSync(new URL("../.github/workflows/release.yml", import.meta.url), "utf8"),
);
const tagJob = isRecord(workflow) && isRecord(workflow.jobs) ? workflow.jobs.tag : undefined;
const steps = stepsOf(tagJob);
const checkout = steps.find(
  (step) => typeof step.uses === "string" && step.uses.startsWith("actions/checkout"),
);
const releaseStep = steps.find((step) => step.name === "Create the tag and the GitHub release");
const script = typeof releaseStep?.run === "string" ? releaseStep.run : "";
if (script === "") throw new Error("The tag job has no release script");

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

/** A repo with one commit per version, in order. Each commit sets `"version"` in apps/cli/package.json. */
function repoWithVersionCommits(versions: string[]): { dir: string; commits: string[] } {
  const dir = mkdtempSync(join(tmpdir(), "release-repo-"));
  dirs.push(dir);
  git(dir, "init", "-q", "-b", "main");
  mkdirSync(join(dir, "apps/cli"), { recursive: true });
  const pkg = join(dir, "apps/cli/package.json");
  const commits = versions.map((version) => {
    writeFileSync(pkg, `{\n  "version": "${version}"\n}\n`);
    git(dir, "add", ".");
    git(dir, "commit", "-q", "-m", `Set ${version}`);
    return git(dir, "rev-parse", "HEAD");
  });
  return { dir, commits };
}

/** Runs the release step with a stub `gh` that logs its calls. */
function runReleaseStep(
  repo: string,
  env: Record<string, string>,
): { status: number; stderr: string; calls: string[]; curlCalls: string[] } {
  const bin = mkdtempSync(join(tmpdir(), "release-bin-"));
  dirs.push(bin);
  const stub = join(bin, "gh");
  writeFileSync(
    stub,
    [
      "#!/bin/sh",
      'echo "$@" >> "$GH_LOG"',
      'case "$1 $2" in',
      '  "release view")',
      '    [ "$STUB_VIEW_FAIL" != 1 ] || { echo "HTTP 500" >&2; exit 1; }',
      '    [ "$STUB_RELEASE_EXISTS" = 1 ] ;;',
      '  "release create") [ "$STUB_CREATE_FAIL" != 1 ] ;;',
      "  *) exit 2 ;;",
      "esac",
      "",
    ].join("\n"),
  );
  chmodSync(stub, 0o755);
  // The release step asks npm for the version's gitHead. The stub writes STUB_PACKUMENT to the -o file, prints STUB_STATUS (default 200) for -w, and exits with STUB_CURL_EXIT if set.
  const curl = join(bin, "curl");
  writeFileSync(
    curl,
    [
      "#!/bin/sh",
      'echo "$@" >> "$CURL_LOG"',
      '[ -z "$STUB_CURL_EXIT" ] || exit "$STUB_CURL_EXIT"',
      'out=/dev/null; while [ $# -gt 0 ]; do case "$1" in -o) out=$2; shift ;; esac; shift; done',
      'printf "%s" "$STUB_PACKUMENT" > "$out"',
      'printf "%s" "${STUB_STATUS:-200}"',
      "",
    ].join("\n"),
  );
  chmodSync(curl, 0o755);
  const log = join(bin, "gh.log");
  const curlLog = join(bin, "curl.log");
  const result = spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", script], {
    cwd: repo,
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      GH_LOG: log,
      CURL_LOG: curlLog,
      GH_TOKEN: "stub",
      GITHUB_REPOSITORY: "AndersCan/zambil",
      GITHUB_SHA: git(repo, "rev-parse", "HEAD"),
      VERSION: "0.2.0",
      PUBLISHED: "false",
      ...env,
    },
  });
  const calls = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [];
  const curlCalls = existsSync(curlLog) ? readFileSync(curlLog, "utf8").trim().split("\n") : [];
  return { status: result.status ?? 1, stderr: result.stderr, calls, curlCalls };
}

test("the release step tags the commit that the push ran on when publish succeeded", () => {
  const { dir, commits } = repoWithVersionCommits(["0.2.0", "0.3.0", "0.2.0"]);
  const result = runReleaseStep(dir, { PUBLISHED: "true" });
  const create = result.calls.find((call) => call.startsWith("release create v0.2.0")) ?? "";
  expect({
    status: result.status,
    target: /--target (\S+)/.exec(create)?.[1],
  }).toEqual({ status: 0, target: commits[2] });
});

test("the release step tags the oldest commit that set the version when npm already had it", () => {
  const { dir, commits } = repoWithVersionCommits(["0.2.0", "0.3.0", "0.2.0"]);
  const result = runReleaseStep(dir, { PUBLISHED: "false" });
  const create = result.calls.find((call) => call.startsWith("release create v0.2.0")) ?? "";
  expect({
    status: result.status,
    target: /--target (\S+)/.exec(create)?.[1],
  }).toEqual({ status: 0, target: commits[0] });
});

test("the release step tags the commit npm got as gitHead when npm already had the version", () => {
  const { dir, commits } = repoWithVersionCommits(["0.2.0", "0.3.0", "0.2.0"]);
  const packument = JSON.stringify({ version: "0.2.0", gitHead: commits[2] });
  const result = runReleaseStep(dir, { PUBLISHED: "false", STUB_PACKUMENT: packument });
  const create = result.calls.find((call) => call.startsWith("release create v0.2.0")) ?? "";
  expect({
    status: result.status,
    target: /--target (\S+)/.exec(create)?.[1],
  }).toEqual({ status: 0, target: commits[2] });
});

test("the release step tags the oldest commit that set the version when npm has no gitHead", () => {
  const { dir, commits } = repoWithVersionCommits(["0.2.0", "0.3.0", "0.2.0"]);
  const packument = JSON.stringify({ version: "0.2.0" });
  const result = runReleaseStep(dir, { PUBLISHED: "false", STUB_PACKUMENT: packument });
  const create = result.calls.find((call) => call.startsWith("release create v0.2.0")) ?? "";
  expect({
    status: result.status,
    target: /--target (\S+)/.exec(create)?.[1],
  }).toEqual({ status: 0, target: commits[0] });
});

test("the release step tags the oldest commit that set the version when npm's gitHead is not in the repo", () => {
  const { dir, commits } = repoWithVersionCommits(["0.2.0", "0.3.0", "0.2.0"]);
  const packument = JSON.stringify({ version: "0.2.0", gitHead: "0".repeat(40) });
  const result = runReleaseStep(dir, { PUBLISHED: "false", STUB_PACKUMENT: packument });
  const create = result.calls.find((call) => call.startsWith("release create v0.2.0")) ?? "";
  expect({
    status: result.status,
    target: /--target (\S+)/.exec(create)?.[1],
  }).toEqual({ status: 0, target: commits[0] });
});

test("the release step checks for the release and creates nothing when it exists", () => {
  const { dir } = repoWithVersionCommits(["0.2.0"]);
  const result = runReleaseStep(dir, { STUB_RELEASE_EXISTS: "1" });
  expect({
    status: result.status,
    viewed: result.calls.some((call) => call.startsWith("release view v0.2.0")),
    created: result.calls.some((call) => call.startsWith("release create")),
  }).toEqual({ status: 0, viewed: true, created: false });
});

test("the release step fails without creating anything when no commit sets the version", () => {
  const { dir } = repoWithVersionCommits(["0.2.0"]);
  const result = runReleaseStep(dir, { PUBLISHED: "false", VERSION: "9.9.9" });
  expect({
    failed: result.status !== 0,
    message: result.stderr.includes("No commit sets zambil 9.9.9"),
    created: result.calls.some((call) => call.startsWith("release create")),
  }).toEqual({ failed: true, message: true, created: false });
});

test("the release step fails after one create call when gh cannot create the release", () => {
  const { dir } = repoWithVersionCommits(["0.2.0"]);
  const result = runReleaseStep(dir, { PUBLISHED: "true", STUB_CREATE_FAIL: "1" });
  expect({
    failed: result.status !== 0,
    creates: result.calls.filter((call) => call.startsWith("release create")).length,
  }).toEqual({ failed: true, creates: 1 });
});

test("the release step fails without creating anything when the npm lookup fails", () => {
  const { dir } = repoWithVersionCommits(["0.2.0"]);
  const result = runReleaseStep(dir, { PUBLISHED: "false", STUB_CURL_EXIT: "22" });
  expect({
    failed: result.status !== 0,
    created: result.calls.some((call) => call.startsWith("release create")),
  }).toEqual({ failed: true, created: false });
});

test("the release step falls back to the first version commit when npm answers 404", () => {
  const { dir, commits } = repoWithVersionCommits(["0.2.0", "0.3.0", "0.2.0"]);
  const result = runReleaseStep(dir, { PUBLISHED: "false", STUB_STATUS: "404" });
  const create = result.calls.find((call) => call.startsWith("release create v0.2.0")) ?? "";
  expect({
    status: result.status,
    target: /--target (\S+)/.exec(create)?.[1],
  }).toEqual({ status: 0, target: commits[0] });
});

test("the release step fails without creating anything when the npm registry answers 500", () => {
  const { dir } = repoWithVersionCommits(["0.2.0"]);
  const result = runReleaseStep(dir, { PUBLISHED: "false", STUB_STATUS: "500" });
  expect({
    failed: result.status !== 0,
    created: result.calls.some((call) => call.startsWith("release create")),
  }).toEqual({ failed: true, created: false });
});

test("the release step retries the npm lookup", () => {
  const { dir } = repoWithVersionCommits(["0.2.0"]);
  const result = runReleaseStep(dir, { PUBLISHED: "false" });
  expect(result.curlCalls.some((call) => call.includes("--retry 3"))).toBe(true);
});

test("the release step still creates the release when gh fails to view it", () => {
  const { dir, commits } = repoWithVersionCommits(["0.2.0"]);
  const result = runReleaseStep(dir, { PUBLISHED: "true", STUB_VIEW_FAIL: "1" });
  const create = result.calls.find((call) => call.startsWith("release create v0.2.0")) ?? "";
  expect({
    status: result.status,
    target: /--target (\S+)/.exec(create)?.[1],
  }).toEqual({ status: 0, target: commits[0] });
});

test("the tag job checks out the full history, because the release step reads older commits", () => {
  expect(isRecord(checkout?.with) ? checkout.with["fetch-depth"] : undefined).toBe(0);
});

// GitHub evaluates these expressions on its side, so the test pins their text: any change to them is a change to the gate.
test("the tag job runs when publish succeeded or npm already had the version, and not otherwise", () => {
  expect(isRecord(tagJob) ? tagJob.if : undefined).toBe(
    "always() && needs.plan.result == 'success' && (needs.publish.result == 'success' || needs.plan.outputs.publish == 'false')",
  );
});

test("the tag job sets PUBLISHED only when publish succeeded", () => {
  expect(isRecord(releaseStep?.env) ? releaseStep.env.PUBLISHED : undefined).toBe(
    "${{ needs.publish.result == 'success' }}",
  );
});
