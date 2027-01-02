import type { AnswerHookOptions, HookAnswer } from "../hook-engine/answer-hook.ts";
import type { PlaygroundNote, PlaygroundStep, PlaygroundTurn } from "@zambil/host/host-types";
import { answerHook } from "../hook-engine/answer-hook.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { HookInput } from "@zambil/core/harness";
import { isNever } from "@zambil/core/is-never";
import { findNote } from "@zambil/core/find-note";
import { resolveNote } from "@zambil/core/resolve-note";
import { parseWikilinkTarget } from "@zambil/core/parse-wikilink-target";
import type { Note } from "@zambil/core/note";
import type { NoteScore } from "@zambil/embed/score-notes";
import { offerKey } from "../hook-engine/session/shown-notes.ts";
import type { ProjectPlace } from "@zambil/core/project-place";
import type { ShownNotes } from "../hook-engine/session/shown-notes.ts";
import { bareReadsRepo } from "../hook/bare-reads-repo.ts";
import { agentWording } from "../hook-engine/context/agent-wording.ts";
import { isTargetShown } from "../hook-engine/context/render-block.ts";
import type { RenderWording } from "@zambil/core/render-wording";
import type { UserEnvironment } from "@zambil/core/locate-repo";

/** The notes that the context already holds, and where the agent works. */
export interface FindSimilarOptions {
  inContext: ShownNotes;
  place: ProjectPlace | undefined;
}

/** The notes similar to a prompt, best first, and the sentence that says why they are missing or partial (`undefined`: none). */
export interface SimilarFound {
  matches: NoteScore[];
  problem: string | undefined;
}

/** Finds the notes similar to a prompt. It never rejects: a failure is a `problem` with no matches. */
export type FindSimilar = (prompt: string, options: FindSimilarOptions) => Promise<SimilarFound>;

/** The steps to replay, the clock, where the agent works (`undefined`: none), the user's environment, and how to find similar notes. */
export interface SimulateSessionOptions {
  steps: PlaygroundStep[];
  now: Date;
  place: ProjectPlace | undefined;
  environment: UserEnvironment;
  findSimilar: FindSimilar;
}

interface HookRun {
  input: HookInput;
  shown: ShownNotes;
  now: Date;
  place: ProjectPlace | undefined;
  environment: UserEnvironment;
  similarNotes?: Note[];
}

interface TurnOptions {
  step: PlaygroundStep;
  answer: HookAnswer;
  repo: ConfigurationRepo;
  now: Date;
  wording: RenderWording;
  similar: SimilarFound | undefined;
}

const offerPrefix = offerKey("");

const sources = { "session-start": "startup", compact: "compact" } as const;

function runHook(repo: ConfigurationRepo, run: HookRun): HookAnswer {
  const hook: AnswerHookOptions = {
    input: run.input,
    now: run.now,
    shown: run.shown,
    bareReadsRepo: bareReadsRepo(repo.root, run.environment),
  };
  if (run.place !== undefined) hook.place = run.place;
  if (run.similarNotes !== undefined) hook.similarNotes = run.similarNotes;
  return answerHook(repo, hook);
}

/** A section recall (`z:<name>#<part>`) is named by its note: the part is not a note of its own. */
const sectionPrefix = "z:";

/**
 * The note a section link names. A note name can hold a `#` (`C# notes`), so the whole target is tried first,
 * then each part before a `#`, longest first. A longer name that more than one note uses stops the search at
 * the note named before the first `#`, but only when the hook shows that note's section; otherwise the hook
 * warns, and the link names no note. A target that names no note gives `undefined`.
 */
function sectionNameOf(target: string, options: TurnContext): string | undefined {
  const { repo } = options;
  const prefixes: string[] = [];
  for (const hash of target.matchAll(/#/g)) prefixes.unshift(target.slice(0, hash.index).trim());
  const candidates = [target.trim(), ...prefixes, parseWikilinkTarget(target).name];
  for (const candidate of candidates) {
    const lookup = resolveNote(repo, { name: candidate, now: options.now });
    if (lookup.kind === "ambiguous") return firstPartNameIfShown(target, options);
    if (lookup.kind === "expired") return undefined;
    if (lookup.kind === "found") return lookup.note.name;
  }
  return undefined;
}

/** The note named before the first `#` of a section link, when the hook shows its section. */
function firstPartNameIfShown(target: string, options: TurnContext): string | undefined {
  const { repo, now, wording } = options;
  const lookup = findNote(repo, { name: parseWikilinkTarget(target).name });
  if (lookup.kind !== "found") return undefined;
  const hash = target.indexOf("#");
  const subpath = hash === -1 ? "" : target.slice(hash);
  const shown = isTargetShown(repo, { target: `${lookup.note.name}${subpath}`, now, wording });
  return shown ? lookup.note.name : undefined;
}

/** The clock and wording that the hook renders a section link with. */
interface TurnContext {
  repo: ConfigurationRepo;
  now: Date;
  wording: RenderWording;
}

/** The note that a key of the shown notes stands for. A name that more than one note uses gives `undefined`: its block is a warning. */
function noteOf(key: string, options: TurnContext): PlaygroundNote | undefined {
  const { repo } = options;
  if (key.startsWith(offerPrefix)) {
    const offered = key.slice(offerPrefix.length);
    const lookup = findNote(repo, { name: offered });
    if (lookup.kind === "ambiguous") return undefined;
    return { name: lookup.kind === "found" ? lookup.note.name : offered, form: "offer" };
  }
  const lookup = resolveNote(repo, { name: key, now: options.now });
  if (lookup.kind === "ambiguous" || lookup.kind === "expired") return undefined;
  if (lookup.kind === "found") return { name: lookup.note.name, form: "content" };
  if (key.startsWith(sectionPrefix)) {
    const name = sectionNameOf(key.slice(sectionPrefix.length), options);
    return name === undefined ? undefined : { name, form: "content" };
  }
  return { name: key, form: "content" };
}

function turnOf(options: TurnOptions): PlaygroundTurn {
  const { step, answer, similar } = options;
  const notes: PlaygroundNote[] = [];
  for (const key of Object.keys(answer.shown)) {
    const note = noteOf(key, options);
    if (note !== undefined) notes.push(note);
  }
  return {
    step,
    context: answer.result.context,
    notes,
    matches: (similar?.matches ?? []).map((match) => ({
      name: match.note.name,
      score: match.score,
    })),
    problem: similar?.problem,
  };
}

/**
 * Replays the steps through `answerHook` and gives one turn per step. It keeps the main context in memory
 * and writes nothing. Each turn is the hook's context and its notes; a prompt also has its similar notes.
 */
export async function simulateSession(
  repo: ConfigurationRepo,
  options: SimulateSessionOptions,
): Promise<PlaygroundTurn[]> {
  const common = { now: options.now, place: options.place, environment: options.environment };
  const wording = agentWording({ root: repo.root });
  const context = { repo, now: options.now, wording };
  const turns: PlaygroundTurn[] = [];
  let main: ShownNotes = {};
  for (const step of options.steps) {
    switch (step.kind) {
      case "session-start":
      case "compact": {
        main = {};
        const answer = runHook(repo, {
          ...common,
          input: { kind: "plain", hook: "session-start", source: sources[step.kind] },
          shown: main,
        });
        main = { ...main, ...answer.shown };
        turns.push(turnOf({ step, answer, ...context, similar: undefined }));
        break;
      }
      case "subagent-start": {
        const answer = runHook(repo, {
          ...common,
          input: { kind: "plain", hook: "subagent-start" },
          shown: {},
        });
        turns.push(turnOf({ step, answer, ...context, similar: undefined }));
        break;
      }
      case "prompt": {
        const similar = await options.findSimilar(step.prompt, {
          inContext: main,
          place: options.place,
        });
        const answer = runHook(repo, {
          ...common,
          input: { kind: "prompt", hook: "prompt", prompt: step.prompt },
          shown: main,
          similarNotes: similar.matches.map((match) => match.note),
        });
        main = { ...main, ...answer.shown };
        turns.push(turnOf({ step, answer, ...context, similar }));
        break;
      }
      default:
        isNever(step);
    }
  }
  return turns;
}
