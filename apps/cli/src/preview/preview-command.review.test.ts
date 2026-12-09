/**
 * Copy into apps/cli/src/preview/ and run `npx vp test run src/preview/preview-command.repro.test.ts`.
 * The contract tests spread `...result` and then overwrite stdout/stderr with the matcher itself,
 * so those fields are never compared. These tests compare the real output.
 */
import { afterEach, describe, expect, test } from "vite-plus/test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { runPreviewCommand } from "./preview-command.ts";
import { tmpdir } from "node:os";

const BODY = "Deploy with the blue script.";
const MODEL_MISSING_STDERR =
  "zambil preview: no similar notes, because the model Xenova/multi-qa-MiniLM-L6-cos-v1 is missing or incomplete in <root>/cache/zambil/models/multi-qa-minilm-l6-cos-v1/3c96c1df3fec9a98a5de76e80877c8bec18498f6. Run `zambil index --repo <root>/notes`.\n";
const WORK_ONLY_STDOUT =
  '<zambil-note name="work-only" kind="note" reason="prompt" path="work-only.md">\nDescription: Work only.\n\nWork rule.\n</zambil-note>\n\nTook <ms> ms, <ms> of it to find similar notes.\n';
const folders: string[] = [];
afterEach(async () => {
  await Promise.all(
    folders.splice(0).map((folder) => rm(folder, { recursive: true, force: true })),
  );
});

async function scenario() {
  const root = await mkdtemp(join(tmpdir(), "zambil-preview-repro-"));
  folders.push(root);
  const repo = join(root, "notes");
  const workingFolder = join(root, "work");
  const environment = {
    home: join(root, "home"),
    workingFolder,
    cacheHome: join(root, "cache"),
    configHome: join(root, "config"),
  };
  const folderPaths = [
    repo,
    workingFolder,
    environment.home,
    environment.cacheHome,
    environment.configHome,
  ];
  await Promise.all(folderPaths.map((folderPath) => mkdir(folderPath, { recursive: true })));
  await writeFile(join(repo, "deploy.md"), `---\ndescription: How to deploy.\n---\n\n${BODY}\n`);
  await writeFile(
    join(repo, "work-only.md"),
    `---\ndescription: Work only.\nhooks: [prompt]\nprojects: [work]\n---\n\nWork rule.\n`,
  );
  return { root, repo, workingFolder, environment };
}

interface NormalizeOptions {
  root: string;
}

function normalize(text: string, options: NormalizeOptions) {
  return text
    .replaceAll(options.root, "<root>")
    .replace(/Took \d+ ms, \d+ ms of it/, "Took <ms> ms, <ms> of it");
}

async function run(args: string[]) {
  const setup = await scenario();
  let stdout = "";
  let stderr = "";
  await runPreviewCommand({
    args: args.map((arg) => arg.replace("$REPO", setup.repo)),
    config: { environment: setup.environment },
    input: { readAll: () => Promise.resolve("") },
    output: {
      write: (text) => void (stdout += text),
      error: (text) => void (stderr += text),
    },
    now: new Date("2026-12-09T12:00:00Z"),
  });
  const options = { root: setup.root };
  return { stdout: normalize(stdout, options), stderr: normalize(stderr, options) };
}

describe("preview repro", () => {
  test("words join with spaces, so z:deploy recalls its note", async () => {
    const result = await run(["--repo", "$REPO", "fix", "z:deploy", "now"]);
    expect(result).toEqual({
      stdout:
        '<zambil-note name="deploy" kind="note" reason="z" path="deploy.md">\nDescription: How to deploy.\n\n' +
        `${BODY}\n</zambil-note>\n\n` +
        '<zambil-note name="work-only" kind="note" reason="prompt" path="work-only.md">\nDescription: Work only.\n\nWork rule.\n</zambil-note>\n\n' +
        "Took <ms> ms, <ms> of it to find similar notes.\n",
      stderr: MODEL_MISSING_STDERR,
    });
  });
  test("a missing --cwd folder names the folder", async () => {
    const result = await run(["--repo", "$REPO", "--cwd", "nope", "fix"]);
    expect(result).toEqual({
      stdout: "",
      stderr:
        "zambil preview: <root>/work/nope is not a folder.\nUsage: zambil preview [--repo <path>] [--cwd <folder>] [--] <prompt>...\n",
    });
  });
  test("a repo that cannot be opened is a zambil preview line", async () => {
    const result = await run(["--repo", "/does/not/exist", "fix"]);
    expect(result).toEqual({
      stdout: "",
      stderr:
        'zambil preview: The configuration repo /does/not/exist does not exist.\nThe path comes from --repo "/does/not/exist". Fix the path, or create the folder.\n',
    });
  });
  test("the no-model hint names --repo", async () => {
    const result = await run(["--repo", "$REPO", "deploy"]);
    expect(result).toEqual({ stdout: WORK_ONLY_STDOUT, stderr: MODEL_MISSING_STDERR });
  });
  test("without --cwd, the working folder decides projects", async () => {
    const result = await run(["--repo", "$REPO", "fix"]);
    expect(result).toEqual({ stdout: WORK_ONLY_STDOUT, stderr: MODEL_MISSING_STDERR });
  });
});
