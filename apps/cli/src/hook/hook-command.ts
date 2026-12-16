import type { Command, CommandRunOptions, ExitCode } from "../command.ts";
import { harness, harnessUsage, parseHarness } from "../harness.ts";
import type { Harness, HookInput, HookName, HookRequest } from "@zambil/core/harness";
import { harnessOption, harnessOptionHelp, parseCommandArgs } from "../parse-command-args.ts";
import { keepSessionNotes, readSessionNotes } from "../hook-engine/session/session-notes.ts";
import { similarProblem, skippedProblem } from "../hook-engine/similar/similar-problems.ts";
import { appendUsage, usageLogPath } from "../usage/usage-log.ts";
import { answerHook } from "../hook-engine/answer-hook.ts";
import { bareReadsRepo } from "./bare-reads-repo.ts";
import type { AnswerHookOptions } from "../hook-engine/answer-hook.ts";
import type { CliConfig } from "../config.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { findProjectPlace } from "@zambil/core/project-place";
import { findSimilarNotes } from "../hook-engine/similar/find-similar-notes.ts";
import type { FindSimilarNotesOptions } from "../hook-engine/similar/find-similar-notes.ts";
import { indexHint } from "../index/index-hint.ts";
import { isScoped } from "@zambil/core/applies-in-place";
import type { Note } from "@zambil/core/note";
import { openRepo } from "../open-repo.ts";
import type { ProjectPlace } from "@zambil/core/project-place";
import { repoOptionHelp } from "../parse-command-args.ts";
import type { SessionNotesOptions } from "../hook-engine/session/session-notes.ts";
import { sharedOptions } from "../parse-command-args.ts";
import type { ShownNotes } from "../hook-engine/session/shown-notes.ts";
import { wrap } from "@zambil/core/either";

interface SimilarToOptions extends CommandRunOptions {
  prompt: string;
  repoFlag: string | undefined;
  inContext: ShownNotes;
  place: ProjectPlace | undefined;
  bareReadsRepo: boolean;
}

/**
 * The notes similar to the prompt. A missing model or index is a message on standard error, and the
 * hook still adds the other notes.
 */
async function similarTo(repo: ConfigurationRepo, options: SimilarToOptions): Promise<Note[]> {
  const { output } = options;
  const findOptions: FindSimilarNotesOptions = {
    prompt: options.prompt,
    now: options.now,
    environment: options.config.environment,
    inContext: options.inContext,
    bareReadsRepo: options.bareReadsRepo,
  };
  if (options.place !== undefined) findOptions.place = options.place;
  const similar = await findSimilarNotes(repo, findOptions);
  const hint = indexHint(options.repoFlag);
  if (!similar.ok) {
    output.error(`zambil hook: ${similarProblem(similar.error, { indexCommand: hint })}\n`);
    return [];
  }
  const { matches, skipped } = similar.value;
  if (skipped > 0) {
    output.error(`zambil hook: ${skippedProblem(skipped, { indexCommand: hint })}\n`);
  }
  return matches.map((match) => match.note);
}

const sessionProblem =
  "zambil hook: cannot keep the notes of this session, so the next hook can add them again:";

interface SessionNotesRunOptions extends SessionNotesOptions {
  output: CommandRunOptions["output"];
}

/** The notes that the context already holds. A file that cannot be removed is a message, and the hook goes on. */
async function sessionNotes(
  request: HookRequest,
  options: SessionNotesRunOptions,
): Promise<ShownNotes> {
  const read = await readSessionNotes(request, options);
  if (read.ok) return read.value;
  options.output.error(`${sessionProblem} ${read.error}\n`);
  return {};
}

/** A `session-start` that starts or resumes a session. After `compact`, the session goes on, so it gets no second warning. */
function isSessionStart(input: HookInput): boolean {
  const isStart = input.kind === "plain" && input.hook === "session-start";
  return isStart && input.source !== "compact";
}

/** The short warning that the harness shows to the user at the start of a session. */
function sessionWarning(problems: string[]): string {
  const text = problems.join(" ");
  return `zambil: ${text} Run zambil doctor to see the fix.`;
}

interface SetupWarningOptions {
  config: CliConfig;
  hook: HookName;
  harness: Harness;
}

/**
 * The warning about the setup, if a check finds a problem. The checks load only at the start of a
 * session, so that the other hooks stay as fast as before. A check that fails gives no warning.
 */
async function setupWarning(
  repo: ConfigurationRepo,
  options: SetupWarningOptions,
): Promise<string | undefined> {
  const loaded = await wrap(import("./session-problems.ts"));
  if (!loaded.ok) return undefined;
  const problems = await wrap(loaded.value.findSessionProblems(repo, options));
  if (!problems.ok || problems.value.length === 0) return undefined;
  return sessionWarning(problems.value);
}

/**
 * The harness reads exit code 2 as a blocking error, so every path exits with 0. A problem goes to
 * standard error, which the harness keeps out of the context. At the start of a session, a broken
 * setup also gets a short warning that the harness shows to the user.
 */
async function runHook(options: CommandRunOptions): Promise<ExitCode> {
  const { output } = options;
  const parsed = parseCommandArgs({
    args: options.args,
    options: { ...sharedOptions, ...harnessOption },
  });
  if (!parsed.ok) {
    output.error(`zambil hook: ${parsed.error}\n${hookCommand.usage}\n`);
    return 0;
  }
  const parsedHarness = parseHarness(parsed.value.values.harness);
  if (!parsedHarness.ok) {
    output.error(`zambil hook: ${parsedHarness.error}\n${hookCommand.usage}\n`);
    return 0;
  }
  const adapter = parsedHarness.value;
  const read = adapter.readInput(await options.input.readAll());
  if (!read.ok) {
    output.error(`zambil hook: ${read.error}\n`);
    return 0;
  }
  if (read.value === undefined) return 0;
  const request = read.value;
  const { input } = request;
  const sessionOptions = { environment: options.config.environment, now: options.now };
  const before = await sessionNotes(request, { ...sessionOptions, output });
  const isStart = isSessionStart(input);
  const repo = openRepo({
    flag: parsed.value.values.repo,
    config: options.config,
    files: options.files,
  });
  if (!repo.ok) {
    output.error(`zambil hook: ${repo.error}\n`);
    const [problem = repo.error] = repo.error.split("\n");
    const warning = sessionWarning([`${problem} No note reaches this session.`]);
    if (isStart) {
      const result = adapter.showsMessage
        ? { context: "", systemMessage: warning }
        : { context: "" };
      output.write(adapter.writeOutput({ result, input }));
    }
    return 0;
  }
  const repoFlag = parsed.value.values.repo;
  const { folder } = request;
  const { home } = options.config.environment;
  const hasScope = repo.value.notes.some((note) => isScoped(note));
  const place = folder === undefined || !hasScope ? undefined : findProjectPlace(folder, { home });
  const isBare = bareReadsRepo(repo.value.root, options.config.environment);
  const similarNotes =
    input.kind === "prompt"
      ? await similarTo(repo.value, {
          ...options,
          prompt: input.prompt,
          repoFlag,
          inContext: before,
          place,
          bareReadsRepo: isBare,
        })
      : [];
  // A harness that shows no message gets no warning, so only a harness that shows one reads its settings here.
  const warns = isStart && adapter.showsMessage;
  const systemMessage = warns
    ? await setupWarning(repo.value, { config: options.config, hook: input.hook, harness: adapter })
    : undefined;
  const answerOptions: AnswerHookOptions = {
    input,
    now: options.now,
    similarNotes,
    shown: before,
    bareReadsRepo: isBare,
  };
  if (systemMessage !== undefined) answerOptions.systemMessage = systemMessage;
  if (place !== undefined) answerOptions.place = place;
  const answer = answerHook(repo.value, answerOptions);
  output.write(adapter.writeOutput({ result: answer.result, input: input }));
  const kept = await keepSessionNotes(request, {
    ...sessionOptions,
    before,
    added: answer.shown,
  });
  if (!kept.ok) output.error(`${sessionProblem} ${kept.error}\n`);
  const entries = answer.used.map((use) => ({
    ...use,
    at: options.now.toISOString(),
    repo: repo.value.root,
    hook: input.hook,
  }));
  const logged = await appendUsage(usageLogPath(options.config.environment), { entries });
  if (!logged.ok) output.error(`zambil hook: cannot log the notes it added: ${logged.error}\n`);
  return 0;
}

/** `zambil hook`: the command that a harness hook runs. It reads the hook JSON on standard input. */
export const hookCommand: Command = {
  summary: `Add the matching notes to ${harness.name}'s context. A ${harness.name} hook runs it.`,
  usage: `Usage: zambil hook [--repo <path>] ${harnessUsage} < hook-input.json`,
  audience: "agent",
  options: [repoOptionHelp, harnessOptionHelp],
  details: [
    `It reads the JSON that ${harness.name} sends to a hook on standard input, and prints the notes that apply.`,
    "At `prompt` it also offers the notes whose description, trigger, name or alias is similar to the prompt: the description and the zambil load command, never the content. It never downloads the model, so run zambil index once first.",
    "It adds or offers each note once in a session or subagent, again when the note changes, and keeps the list in $XDG_CACHE_HOME/zambil/sessions/ or ~/.cache/zambil/sessions/. A note that the prompt names with z:<name> comes each time.",
    "After a rewind, a note that a prompt after the rewind point added stays out until a clear, a compact or a new session. Name it with z:<name> to get it back.",
    "It prints nothing when no note applies, or the context already holds each one, and the setup works, and it always exits with 0, so that it never blocks a session.",
    "A note with projects or paths applies only in that project or under that path, from the cwd of the hook input. Without a cwd, such a note does not apply.",
    "At `session-start`, it warns the user in one line when the setup is broken, for example a moved notes folder, and points to zambil doctor.",
    "Run `zambil install` to set up the hooks. The file packages/claude-code/README.md in the zambil repo describes them.",
  ].join("\n"),
  run: runHook,
};
