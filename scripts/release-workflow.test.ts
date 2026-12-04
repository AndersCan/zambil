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
import { runInNewContext } from "node:vm";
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

type Results = { plan: string; publish: string; planPublish: string };

/** Evaluates an expression of the tag job for these results of the jobs it needs. */
function evaluate(expression: string, results: Results): string {
  const code = expression
    .replaceAll("needs.plan.outputs.publish", "results.planPublish")
    .replaceAll("needs.plan.result", "results.plan")
    .replaceAll("needs.publish.result", "results.publish")
    .replaceAll("always()", "true")
    .replaceAll("success()", '(results.plan === "success" && results.publish === "success")');
  return String(runInNewContext(code, { results }));
}

/** Whether the tag job's `if:` lets it run. GitHub adds `success()` to a condition that calls no status function. */
function tagRuns(results: Results): boolean {
  const condition = /^    if: (.+)$/m.exec(job)?.[1] ?? "";
  const expression = /\b(always|success)\(\)/.test(condition)
    ? condition
    : `success() && (${condition})`;
  return evaluate(expression, results) === "true";
}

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
      GITHUB_SHA: git(repo, "rev-parse", "HEAD"),
      VERSION: "0.2.0",
      PUBLISHED: "false",
      ...env,
    },
  });
  const calls = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [];
  if (script === "") throw new Error("The tag job has no release script");
  return { status: result.status ?? 1, stderr: result.stderr, calls };
}

test("the release step tags the commit that the push ran on when publish succeeded", () => {
  const { dir } = repoWithVersions();
  const head = git(dir, "rev-parse", "HEAD");
  const result = runReleaseStep(dir, { PUBLISHED: "true" });
  const create = result.calls.find((call) => call.startsWith("release create v0.2.0")) ?? "";
  expect({
    status: result.status,
    target: /--target (\S+)/.exec(create)?.[1],
  }).toEqual({ status: 0, target: head });
});

test("the release step tags the commit that first set the version when npm already had it", () => {
  const { dir, settingCommit } = repoWithVersions();
  const result = runReleaseStep(dir, { PUBLISHED: "false" });
  const create = result.calls.find((call) => call.startsWith("release create v0.2.0")) ?? "";
  expect({
    status: result.status,
    target: /--target (\S+)/.exec(create)?.[1],
  }).toEqual({ status: 0, target: settingCommit });
});

test("the release step checks for the release and creates nothing when it exists", () => {
  const { dir } = repoWithVersions();
  const result = runReleaseStep(dir, { STUB_RELEASE_EXISTS: "1" });
  expect({
    status: result.status,
    viewed: result.calls.some((call) => call.startsWith("release view v0.2.0")),
    created: result.calls.some((call) => call.startsWith("release create")),
  }).toEqual({ status: 0, viewed: true, created: false });
});

test("the release step fails without creating anything when no commit sets the version", () => {
  const { dir } = repoWithVersions();
  const result = runReleaseStep(dir, { PUBLISHED: "false", VERSION: "9.9.9" });
  expect({
    failed: result.status !== 0,
    message: result.stderr.includes("No commit sets zambil 9.9.9"),
    created: result.calls.some((call) => call.startsWith("release create")),
  }).toEqual({ failed: true, message: true, created: false });
});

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

test("the release step tags the oldest commit that set the version", () => {
  const { dir, commits } = repoWithVersionCommits(["0.2.0", "0.3.0", "0.2.0"]);
  const result = runReleaseStep(dir, { PUBLISHED: "false" });
  const create = result.calls.find((call) => call.startsWith("release create v0.2.0")) ?? "";
  expect({
    status: result.status,
    target: /--target (\S+)/.exec(create)?.[1],
  }).toEqual({ status: 0, target: commits[0] });
});

test("the release step fails without creating a second release when gh cannot create it", () => {
  const { dir } = repoWithVersions();
  const result = runReleaseStep(dir, { PUBLISHED: "true", STUB_CREATE_FAIL: "1" });
  expect({
    failed: result.status !== 0,
    creates: result.calls.filter((call) => call.startsWith("release create")).length,
  }).toEqual({ failed: true, creates: 1 });
});

test("the tag job runs when publish succeeded or npm already had the version, and not otherwise", () => {
  const cases: [Results, boolean][] = [
    [{ plan: "success", publish: "success", planPublish: "true" }, true],
    [{ plan: "success", publish: "skipped", planPublish: "false" }, true],
    [{ plan: "success", publish: "failure", planPublish: "true" }, false],
    [{ plan: "success", publish: "skipped", planPublish: "true" }, false],
    [{ plan: "failure", publish: "skipped", planPublish: "false" }, false],
  ];
  expect(cases.map(([results]) => tagRuns(results))).toEqual(cases.map(([, runs]) => runs));
});

test("the tag job sets PUBLISHED only when publish succeeded", () => {
  const expression = /PUBLISHED: \$\{\{ (.+?) \}\}/.exec(job)?.[1] ?? "";
  const values = ["success", "skipped", "failure"].map((publish) =>
    evaluate(expression, { plan: "success", publish, planPublish: "true" }),
  );
  expect(values).toEqual(["true", "false", "false"]);
});
