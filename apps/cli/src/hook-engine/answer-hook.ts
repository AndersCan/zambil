import { agentWording, listNotes } from "./context/agent-wording.ts";
import { defaultBudget, fitContext } from "./context/fit-context.ts";
import type { HookInput, HookResult } from "@zambil/core/harness";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { BlockUse, ContextBlock } from "./context/fit-context.ts";
import { hookBlocks } from "./hook-notes/hook-blocks.ts";
import { isNever } from "@zambil/core/is-never";
import type { Note } from "@zambil/core/note";
import { offerKey } from "./session/shown-notes.ts";
import type { ProjectPlace } from "@zambil/core/project-place";
import { recallBlocks } from "./recall/recall-blocks.ts";
import type { RenderWording } from "@zambil/core/render-wording";
import type { ShownNotes } from "./session/shown-notes.ts";
import { similarOffers } from "./similar/similar-offers.ts";
/**
 * The parsed hook input, the clock, the notes whose description, a trigger, a name or an alias is similar to the prompt, best first,
 * a message for the user, such as a warning about the setup, the notes that the context already holds,
 * and where the agent works. Without a place, a note with `projects` or `paths` is left out.
 */
export interface AnswerHookOptions {
  input: HookInput;
  now: Date;
  similarNotes?: Note[];
  systemMessage?: string;
  shown?: ShownNotes;
  place?: ProjectPlace;
  /** A command with no `--repo` reads the repo, so the printed commands leave its path out. */
  bareReadsRepo?: boolean;
}

/**
 * What the hook adds to the context, the notes that it adds or offers, to keep for the next hook, and
 * the use of each note that reached the agent in full or as an offer, in order, for the usage log.
 */
export interface HookAnswer {
  result: HookResult;
  shown: ShownNotes;
  used: BlockUse[];
}

interface BlocksOptions extends AnswerHookOptions {
  wording: RenderWording;
  findMore: string;
}

/**
 * A note that the context holds in this version is left out, and so is an offer that it holds in this
 * version. A changed note comes again. An offer never keeps out the content.
 */
function isNew(block: ContextBlock, options: BlocksOptions): boolean {
  const shown = options.shown ?? {};
  if (shown[block.key] === block.version) return false;
  return block.form === "content" || shown[offerKey(block.key)] !== block.version;
}

interface PromptBlocksOptions extends BlocksOptions {
  prompt: string;
}

type HookRepo = Pick<ConfigurationRepo, "root" | "names" | "notes">;

/**
 * The prompt blocks in order: the notes that the prompt names, the notes of the hook, then the offers
 * of the similar notes. `fitContext` leaves out a note that an earlier block already added. A note that
 * the user names always comes, because the user asked for it.
 */
function promptBlocks(repo: HookRepo, options: PromptBlocksOptions): ContextBlock[] {
  const notes = options.similarNotes ?? [];
  const added = [...hookBlocks(repo, options), ...similarOffers(repo, { ...options, notes })];
  const fresh = added.filter((block) => isNew(block, options));
  return [...recallBlocks(repo, options), ...fresh];
}

/** At a hook, a note that the context holds is left out. */
function hookNotes(repo: HookRepo, options: BlocksOptions): ContextBlock[] {
  const blocks = hookBlocks(repo, options);
  return blocks.filter((block) => isNew(block, options));
}

function contextBlocks(repo: HookRepo, options: BlocksOptions): ContextBlock[] {
  const { input } = options;
  switch (input.kind) {
    case "prompt":
      return promptBlocks(repo, { ...options, prompt: input.prompt });
    case "plain":
      return hookNotes(repo, options);
    default:
      return isNever(input);
  }
}

/**
 * What one hook adds: the notes and offers that apply, and the message for the user. The harness writes
 * it in its own format. A hook that matches nothing adds nothing. A note in `shown` with the same version
 * is in the context already, so only a `z:<name>` adds it again.
 */
export function answerHook(repo: HookRepo, options: AnswerHookOptions): HookAnswer {
  const repoWording = { root: repo.root, bareReadsRepo: options.bareReadsRepo === true };
  const wording = agentWording(repoWording);
  const findMore = listNotes(repoWording);
  const blocks = contextBlocks(repo, { ...options, wording, findMore });
  const fitted = fitContext(blocks, { budget: defaultBudget, findMore });
  const shown: ShownNotes = {};
  const used: BlockUse[] = [];
  for (const block of fitted.shown) {
    const key = block.form === "offer" ? offerKey(block.key) : block.key;
    shown[key] = block.version;
    if (block.use !== undefined) used.push(block.use);
  }
  for (const block of fitted.offered) {
    if (block.use !== undefined) used.push({ note: block.use.note, reason: "offer" });
  }
  const result: HookResult = { context: fitted.text };
  if (options.systemMessage !== undefined) result.systemMessage = options.systemMessage;
  return { result, shown, used };
}
