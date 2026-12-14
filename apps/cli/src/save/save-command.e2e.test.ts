import { describe, expect, test } from "vite-plus/test";
import { tmpdir } from "node:os";
import { mkdir, mkdtemp, readFile, symlink, writeFile } from "node:fs/promises";
import { checkSimilar } from "../doctor/check-similar.ts";
import { realHome } from "../config.ts";
import type { CliConfig } from "../config.ts";
import { existsSync } from "node:fs";
import { harness } from "../harness.ts";
import { join } from "node:path";
import { loadRepo } from "@zambil/core/load-repo";
import { openNoteSearch } from "@zambil/embed/open-note-search";
import { saveCommand } from "./save-command.ts";
import { searchModel } from "@zambil/embed/search-model";
import { writeTestRepo } from "@zambil/core/write-test-repo";
import { writeTestSearchFiles } from "@zambil/embed/write-test-search-files";
interface RunOptions {
  input?: string;
  config?: CliConfig;
}

const defaultConfig = { environment: { home: "/home/ada", workingFolder: "/" } };

async function run(args: string[], options: RunOptions = {}) {
  const printed = { stdout: "", stderr: "" };
  const output = {
    write: (text: string) => {
      printed.stdout += text;
    },
    error: (text: string) => {
      printed.stderr += text;
    },
  };
  const text = options.input;
  const input = {
    readAll: () =>
      text === undefined ? Promise.reject(new Error("read standard input")) : Promise.resolve(text),
  };
  const config = options.config ?? defaultConfig;
  const code = await saveCommand.run({ args, config, input, output, now: new Date(2026, 10, 27) });
  return { code, ...printed };
}

const note = "---\ndescription: How to deploy.\n---\n\nRun `make deploy`.\n";

const welcome = "---\ndescription: Shows that zambil works.\nhooks: [session-start]\n---\nHello.\n";

/** A machine with its own home and cache folder, and the config that reads them. */
async function testMachine(): Promise<CliConfig> {
  const home = await mkdtemp(join(tmpdir(), "zambil-home-"));
  const environment = { home, workingFolder: home, cacheHome: join(home, "cache") };
  return { environment, variables: { CLAUDE_CONFIG_DIR: join(home, "claude") } };
}

/** A machine whose cache links to the model in the shared cache, so that a save can load it. */
async function machineWithModel(): Promise<CliConfig> {
  const shared = { home: realHome(), workingFolder: "/" };
  const loaded = await openNoteSearch(shared, { report: () => undefined, download: "allow" });
  if (!loaded.ok) throw new Error(loaded.error);
  const config = await testMachine();
  const cache = join(config.environment.cacheHome ?? "", "zambil");
  await mkdir(cache, { recursive: true });
  await symlink(join(realHome(), ".cache", "zambil", "models"), join(cache, "models"));
  return config;
}

/** The config of the machine that the check reads. */
interface SimilarCheckOptions {
  config: CliConfig;
}

/** The doctor line for similar notes, for the repo as it is on disk now. */
function similarCheck(root: string, options: SimilarCheckOptions) {
  const repo = loadRepo(root);
  if (!repo.ok) throw new Error(repo.error.message);
  return checkSimilar(repo.value, { environment: options.config.environment, repoFlag: root });
}

describe("saveCommand and the index for similar notes", () => {
  test(
    "adds the new note to the index when the model is in the cache, so doctor finds nothing to fix",
    { timeout: 120_000 },
    async () => {
      const config = await machineWithModel();
      const root = await writeTestRepo({ "zambil-welcome.md": welcome });
      const result = await run(["deploy", "--repo", root, "--no-expires"], { input: note, config });
      expect({ result, check: await similarCheck(root, { config }) }).toEqual({
        result: { code: 0, stdout: "Created deploy.md.\n", stderr: "" },
        check: {
          level: "ok",
          text: "The model and the index for similar notes are ready: 4 descriptions, triggers and names.",
        },
      });
    },
  );

  test("saves the note when the model does not load, and says how to index", async () => {
    const config = await testMachine();
    const root = await writeTestRepo({});
    const written = await writeTestSearchFiles(config.environment, { root, texts: [] });
    if (!written.ok) throw new Error(written.error);
    const result = await run(["deploy", "--repo", root, "--no-expires"], { input: note, config });
    expect({ result, isSaved: existsSync(join(root, "deploy.md")) }).toEqual({
      result: {
        code: 0,
        stdout: "Created deploy.md.\n",
        stderr: expect.stringMatching(
          /^deploy\.md: warning: zambil cannot add the note to the index for similar notes: .+\. Run zambil index --repo .+\.\n$/s,
        ),
      },
      isSaved: true,
    });
  });

  test("a verified save does not load a cached model, even when the index lacks the note", async () => {
    const config = await testMachine();
    const root = await writeTestRepo({ "zambil-welcome.md": welcome });
    const created = await run(["alpha", "--repo", root, "--no-expires"], {
      input: "---\ndescription: Alpha facts.\n---\n\nAlpha text.\n",
      config,
    });
    if (created.code !== 0) throw new Error(created.stderr);
    const cache = join(config.environment.cacheHome ?? "", "zambil", "models");
    const modelFolder = join(cache, "multi-qa-minilm-l6-cos-v1", searchModel.revision);
    await mkdir(modelFolder, { recursive: true });
    await writeFile(
      join(modelFolder, "model_quantized.onnx"),
      Buffer.alloc(searchModel.weights.bytes),
    );
    await writeFile(join(modelFolder, "vocab.txt"), Buffer.alloc(searchModel.vocabulary.bytes));
    const result = await run(["alpha", "--repo", root, "--verified", "--expires", "2030-01-01"], {
      config,
    });
    expect({
      code: result.code,
      stdout: result.stdout,
      hasIndexWarning: result.stderr.includes("index"),
    }).toEqual({
      code: 0,
      stdout: expect.stringContaining("Verified alpha.md."),
      hasIndexWarning: false,
    });
  });

  test("never downloads a model that is not in the cache", async () => {
    const config = await testMachine();
    const root = await writeTestRepo({});
    const result = await run(["deploy", "--repo", root, "--no-expires"], { input: note, config });
    const models = join(config.environment.cacheHome ?? "", "zambil", "models");
    expect({ result, hasModels: existsSync(models) }).toEqual({
      result: { code: 0, stdout: "Created deploy.md.\n", stderr: "" },
      hasModels: false,
    });
  });
});

describe("saveCommand and notes with a similar description", () => {
  test(
    "refuses a new note that repeats a current note, unless --allow-similar is given",
    { timeout: 120_000 },
    async () => {
      const config = await machineWithModel();
      const blog = [
        "---",
        "description: How to deploy the blog.",
        "expires: 2027-06-01",
        'when-expired: "[[deploy-blog]]"',
        "---",
        "Run `make blog`.",
        "",
      ].join("\n");
      const root = await writeTestRepo({ "ops/deploy-blog.md": blog });
      const repeat = "---\ndescription: Steps to deploy the blog.\n---\nRun `make blog`.\n";
      const other = "---\ndescription: How to write a commit message.\n---\nShort.\n";
      const refused = await run(["publish-blog", "--repo", root, "--no-expires"], {
        input: repeat,
        config,
      });
      const isRefusedSaved = existsSync(join(root, "publish-blog.md"));
      const merged = "---\ndescription: How to deploy the blog.\n---\nRun `make blog` from main.\n";
      const rewrite = await run(
        ["deploy-blog", "--rewrite", "--expires", "2027-06-01", "--repo", root],
        { input: merged, config },
      );
      const rewritten = await readFile(join(root, "ops/deploy-blog.md"), "utf8");
      const allowed = await run(
        ["publish-blog", "--repo", root, "--no-expires", "--allow-similar"],
        {
          input: repeat,
          config,
        },
      );
      const distinct = await run(["commit-messages", "--repo", root, "--no-expires"], {
        input: other,
        config,
      });
      const refusal = {
        code: refused.code,
        stdout: refused.stdout,
        lines: refused.stderr.split("\n"),
      };
      expect({ refusal, isRefusedSaved, rewrite, rewritten, allowed, distinct }).toEqual({
        refusal: {
          code: 1,
          stdout: "",
          lines: [
            'zambil did not save "publish-blog". A current note has a very similar description:',
            "  SCORE  NAME         PATH                DESCRIPTION",
            expect.stringMatching(
              /^ {2}0\.9\d {3}deploy-blog {2}ops\/deploy-blog\.md {2}How to deploy the blog\.$/,
            ),
            "If the new note says the same, put its text into deploy-blog, the best match, instead. This command keeps the expiry of that note:",
            `  zambil save deploy-blog --rewrite --expires 2027-06-01 --repo ${root} < merged-text.md`,
            "If it is about something else, run the same save again with --allow-similar.",
            "",
          ],
        },
        isRefusedSaved: false,
        rewrite: { code: 0, stdout: "Rewrote ops/deploy-blog.md.\n", stderr: "" },
        rewritten: blog.replace("Run `make blog`.", "\nRun `make blog` from main."),
        allowed: { code: 0, stdout: "Created publish-blog.md.\n", stderr: "" },
        distinct: { code: 0, stdout: "Created commit-messages.md.\n", stderr: "" },
      });
    },
  );

  test(
    "does not refuse a new note whose description is close to a trigger of another note",
    { timeout: 120_000 },
    async () => {
      const config = await machineWithModel();
      const conventions =
        "---\ndescription: Team conventions for git commits.\ntriggers: [write a commit message]\n---\nShort.\n";
      const root = await writeTestRepo({ "git/conventions.md": conventions });
      const input = "---\ndescription: How to write a good commit message.\n---\nShort.\n";
      const saved = await run(["commit-messages", "--repo", root, "--no-expires"], {
        input,
        config,
      });
      expect(saved).toEqual({ code: 0, stdout: "Created commit-messages.md.\n", stderr: "" });
    },
  );
});

describe("saveCommand and the name of another note", () => {
  test(
    "does not refuse a new note whose description repeats the name of another note",
    { timeout: 120_000 },
    async () => {
      const config = await machineWithModel();
      const rotate = "---\ndescription: How to rotate the API keys.\n---\nRotate.\n";
      const root = await writeTestRepo({ "ops/deploy-blog.md": rotate });
      const input = "---\ndescription: Deploy blog.\n---\nRun `make blog`.\n";
      const saved = await run(["publish-blog", "--repo", root, "--no-expires"], {
        input,
        config,
      });
      expect(saved).toEqual({ code: 0, stdout: "Created publish-blog.md.\n", stderr: "" });
    },
  );
});

describe("saveCommand and zambil install", () => {
  test("says to run zambil install only for a hook of this repo that has no zambil hook yet", async () => {
    const config = await testMachine();
    const claude = config.variables?.CLAUDE_CONFIG_DIR ?? "";
    const settings = join(claude, "settings.json");
    const root = await writeTestRepo({});
    const otherRoot = await writeTestRepo({});
    const handler = { type: "command", command: `zambil hook --repo ${root}` };
    const hooks = {
      SessionStart: [{ hooks: [handler] }],
      UserPromptSubmit: [{ hooks: [handler] }],
    };
    await mkdir(claude, { recursive: true });
    await writeFile(settings, JSON.stringify({ hooks }));
    const startNote = "---\ndescription: Greet.\nhooks: [session-start]\n---\nHello.\n";
    const toolNote = "---\ndescription: Shell.\nhooks: [subagent-start]\n---\nUse bash.\n";
    const atStart = await run(["greet", "--repo", root, "--no-expires"], {
      input: startNote,
      config,
    });
    const atTool = await run(["shell", "--repo", root, "--no-expires"], {
      input: toolNote,
      config,
    });
    const inOtherRepo = await run(["shell", "--repo", otherRoot, "--no-expires"], {
      input: toolNote,
      config,
    });
    await writeFile(settings, "{}");
    const withoutHooks = await run(["pipes", "--repo", otherRoot, "--no-expires"], {
      input: toolNote.replace("Shell.", "Join two programs with a pipe."),
      config,
    });
    const atNoHooks = withoutHooks.stderr.split("\n")[0];
    expect({ atStart, atTool, inOtherRepo, atNoHooks }).toEqual({
      atNoHooks: `The note names subagent-start, but the zambil hooks in ${settings} do not run there yet for this note.`,
      atStart: { code: 0, stdout: "Created greet.md.\n", stderr: "" },
      atTool: {
        code: 0,
        stdout: "Created shell.md.\n",
        stderr: [
          `The note names subagent-start, but the zambil hooks in ${settings} do not run there yet for this note.`,
          `To connect it, the user runs: zambil install --repo ${root}`,
          `Then the note reaches the agent from the next ${harness.name} session on.`,
          "",
        ].join("\n"),
      },
      inOtherRepo: { code: 0, stdout: "Created shell.md.\n", stderr: "" },
    });
  });

  test("gives no install hint for a note that names an old hook name", async () => {
    const config = await testMachine();
    const claude = config.variables?.CLAUDE_CONFIG_DIR ?? "";
    const root = await writeTestRepo({});
    await mkdir(claude, { recursive: true });
    await writeFile(join(claude, "settings.json"), "{}");
    const oldNote = "---\ndescription: Greet.\nhooks: [SessionStart]\n---\nHello.\n";
    const saved = await run(["greet", "--repo", root, "--no-expires"], { input: oldNote, config });
    expect(saved).toEqual({ code: 0, stdout: "Created greet.md.\n", stderr: "" });
  });
});
