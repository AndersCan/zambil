import { claudeCodeWording, listNotes } from "./context/claude-code-wording.ts";
import { defaultBudget, fitContext } from "./context/fit-context.ts";
import { formatHookOutput, formatSystemMessage } from "./context/format-hook-output.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { ContextBlock } from "./context/fit-context.ts";
import type { FormatHookOutputOptions } from "./context/format-hook-output.ts";
import { hookBlocks } from "./hook-notes/hook-blocks.ts";
import type { HookInput } from "./hook-input/parse-hook-input.ts";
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
}

/** The standard output for the hook, and the notes that it adds or offers, to keep for the next hook. */
export interface HookAnswer {
  output: string;
  shown: ShownNotes;
}

interface BlocksOptions extends AnswerHookOptions {
  wording: RenderWording;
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

/**
 * A note at `Stop` or `SubagentStop` makes the agent continue so that it acts on the note, at each stop.
 * At every other hook, a note that the context holds is left out.
 */
const everyTimeHooks = new Set(["Stop", "SubagentStop"]);

function hookNotes(repo: HookRepo, options: BlocksOptions): ContextBlock[] {
  const blocks = hookBlocks(repo, options);
  if (everyTimeHooks.has(options.input.hookEventName)) return blocks;
  return blocks.filter((block) => isNew(block, options));
}

function contextBlocks(repo: HookRepo, options: BlocksOptions): ContextBlock[] {
  const { input } = options;
  switch (input.kind) {
    case "prompt":
      return promptBlocks(repo, { ...options, prompt: input.prompt });
    case "plain":
    case "tool":
      return hookNotes(repo, options);
    default:
      return isNever(input);
  }
}

function formatOutput(text: string, options: AnswerHookOptions): string {
  const { systemMessage } = options;
  if (text === "") return systemMessage === undefined ? "" : formatSystemMessage(systemMessage);
  const outputOptions: FormatHookOutputOptions = { hookEventName: options.input.hookEventName };
  if (systemMessage !== undefined) outputOptions.systemMessage = systemMessage;
  return formatHookOutput(text, outputOptions);
}

/**
 * The standard output for one Claude Code hook: the notes and offers that apply, as the JSON that the hook reads.
 * It is empty when nothing applies and there is no message, so that a hook that matches nothing adds nothing.
 * A note in `shown` with the same version is in the context already, so only a `z:<name>` adds it again.
 */
export function answerHook(repo: HookRepo, options: AnswerHookOptions): HookAnswer {
  const wording = claudeCodeWording({ root: repo.root });
  const blocks = contextBlocks(repo, { ...options, wording });
  const findMore = listNotes({ root: repo.root });
  const fitted = fitContext(blocks, { budget: defaultBudget, findMore });
  const shown: ShownNotes = {};
  for (const block of fitted.shown) {
    const key = block.form === "offer" ? offerKey(block.key) : block.key;
    shown[key] = block.version;
  }
  return { output: formatOutput(fitted.text, options), shown };
}
