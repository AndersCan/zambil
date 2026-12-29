import type { AnswerHookOptions, HookAnswer } from "../hook-engine/answer-hook.ts";
import type { PlaygroundNote, PlaygroundStep, PlaygroundTurn } from "@zambil/host/host-types";
import { answerHook } from "../hook-engine/answer-hook.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { HookInput } from "@zambil/core/harness";
import { isNever } from "@zambil/core/is-never";
import { nameKey } from "@zambil/core/index-names";
import { parseWikilinkTarget } from "@zambil/core/parse-wikilink-target";
import type { Note } from "@zambil/core/note";
import type { NoteScore } from "@zambil/embed/score-notes";
import { offerKey } from "../hook-engine/session/shown-notes.ts";
import type { ProjectPlace } from "@zambil/core/project-place";
import type { ShownNotes } from "../hook-engine/session/shown-notes.ts";
import { bareReadsRepo } from "../hook/bare-reads-repo.ts";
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
  names: NoteNames;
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

/**
 * Every note's filename and alias, by `nameKey`, to the note's filename. A filename wins over an alias.
 * A name that more than one note uses is `ambiguous`: the hook warns about it, so no note is shown for it.
 */
interface NoteNames {
  spellings: Map<string, string>;
  ambiguous: Set<string>;
}

function noteNames(repo: ConfigurationRepo): NoteNames {
  const spellings = new Map<string, string>();
  for (const note of repo.notes) {
    spellings.set(nameKey(note.name), note.name);
  }
  for (const note of repo.notes) {
    for (const alias of note.aliases) {
      const key = nameKey(alias);
      if (!spellings.has(key)) spellings.set(key, note.name);
    }
  }
  const ambiguous = new Set<string>();
  for (const [key, entries] of repo.names) {
    if (entries.length > 1) ambiguous.add(key);
  }
  for (const key of ambiguous) spellings.delete(key);
  return { spellings, ambiguous };
}

function spellingOf(key: string, names: NoteNames): string {
  return names.spellings.get(key) ?? key;
}

/** A section recall (`z:<name>#<part>`) is named by its note: the part is not a note of its own. */
const sectionPrefix = "z:";

/**
 * The note a section link names. A note name can hold a `#` (`C# notes`), so the whole target is tried first,
 * then each part before a `#`, longest first. A target that names no note gives `undefined`.
 */
function sectionNameOf(target: string, names: NoteNames): string | undefined {
  const prefixes: string[] = [];
  for (const hash of target.matchAll(/#/g)) prefixes.unshift(target.slice(0, hash.index).trim());
  const candidates = [target.trim(), ...prefixes];
  for (const candidate of candidates) {
    const name = names.spellings.get(candidate);
    if (name !== undefined) return name;
  }
  return names.spellings.get(parseWikilinkTarget(target).name);
}

/** The note that a key of the shown notes stands for. A name that no note has gives `undefined`: its block is a warning. */
function noteOf(key: string, names: NoteNames): PlaygroundNote | undefined {
  if (key.startsWith(offerPrefix)) {
    const offered = key.slice(offerPrefix.length);
    if (names.ambiguous.has(offered)) return undefined;
    return { name: spellingOf(offered, names), form: "offer" };
  }
  if (key.startsWith(sectionPrefix)) {
    const target = key.slice(sectionPrefix.length);
    const name = sectionNameOf(target, names);
    return name === undefined ? undefined : { name, form: "content" };
  }
  if (names.ambiguous.has(key)) return undefined;
  return { name: spellingOf(key, names), form: "content" };
}

function turnOf(options: TurnOptions): PlaygroundTurn {
  const { step, answer, names, similar } = options;
  const notes: PlaygroundNote[] = [];
  for (const key of Object.keys(answer.shown)) {
    const note = noteOf(key, names);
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
  const names = noteNames(repo);
  const common = { now: options.now, place: options.place, environment: options.environment };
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
        turns.push(turnOf({ step, answer, names, similar: undefined }));
        break;
      }
      case "subagent-start": {
        const answer = runHook(repo, {
          ...common,
          input: { kind: "plain", hook: "subagent-start" },
          shown: {},
        });
        turns.push(turnOf({ step, answer, names, similar: undefined }));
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
        turns.push(turnOf({ step, answer, names, similar }));
        break;
      }
      default:
        isNever(step);
    }
  }
  return turns;
}
