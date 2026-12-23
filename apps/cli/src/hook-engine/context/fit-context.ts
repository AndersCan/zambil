import type { UsageReason } from "@zambil/core/usage-entry";

/** What a block puts in the context: the content of a note, or only the offer to load it. */
export type BlockForm = "content" | "offer";

/** The note that a block gives the agent, by its name, and why: what the usage log keeps of it. */
export interface BlockUse {
  note: string;
  reason: UsageReason;
}

/**
 * One note for the context: its block, the offer that stands in its place if the block does not fit,
 * a key, the version of the note from `noteVersion`, and the use to log when it reaches the agent (none
 * for a warning). A later block with the key of an earlier one is left out, so that no note comes twice.
 */
export interface ContextBlock {
  key: string;
  form: BlockForm;
  text: string;
  pointer: string;
  /** The offer without the description, for when `pointer` does not fit. */
  shortPointer?: string;
  version: string;
  use?: BlockUse;
}

/**
 * The harness saves a hook text over 10,000 characters to a file and shows only a preview, so zambil
 * stays below it. Full notes take up to `full`, and the list of the notes that did not fit up to `total`.
 */
export interface ContextBudget {
  full: number;
  total: number;
}

/** Leaves room for the list of notes that did not fit. */
export const defaultBudget: ContextBudget = { full: 8000, total: 9500 };

/** How many characters the text can use, and the sentence that tells how to find the notes that the list leaves out. */
export interface FitContextOptions {
  budget: ContextBudget;
  findMore: string;
}

const paragraphBreak = 2;

/** Least room for the last block, which counts the notes that the list leaves out. */
const unlistedBlockRoom = 300;

interface LeftOutOptions extends FitContextOptions {
  used: number;
}

interface LeftOut {
  text: string;
  listed: ContextBlock[];
}

/** The characters used so far in the list, and the room the list has in all. */
interface ListSpace {
  used: number;
  room: number;
}

/** Whether an offer and the line break after it fit in the room that is left. */
function offerFits(offer: string, space: ListSpace): boolean {
  return space.used + offer.length + 1 <= space.room;
}

interface UnlistedBlockOfOptions {
  findMore: string;
}

/** The block that counts the notes left out, for `count` of them: the longest one that `count` can make. */
function unlistedBlockOf(count: number, options: UnlistedBlockOfOptions): string {
  const notes = count === 1 ? "1 more note is" : `${count} more notes are`;
  return `<zambil-more>${notes} not listed. ${options.findMore}</zambil-more>`;
}

function leftOutList(pointers: ContextBlock[], options: LeftOutOptions): LeftOut {
  const lines: string[] = [];
  const listed: ContextBlock[] = [];
  const reserved = unlistedBlockOf(pointers.length, options).length;
  const room = options.budget.total - Math.max(unlistedBlockRoom, reserved);
  let used = options.used;
  for (const block of pointers) {
    const space = { used, room };
    const offer = offerFits(block.pointer, space) ? block.pointer : block.shortPointer;
    if (offer === undefined || !offerFits(offer, space)) continue;
    lines.push(offer);
    listed.push(block);
    used += offer.length + 1;
  }
  const unlisted = pointers.length - listed.length;
  const unlistedBlock = unlistedBlockOf(unlisted, options);
  if (unlisted > 0) lines.push(unlistedBlock);
  return { text: lines.join("\n"), listed };
}

/**
 * The text for the context, and the blocks that it holds in full. A block that became its pointer is not in `shown`,
 * but its pointer that is listed in the text reaches the agent, so it is in `offered`.
 */
export interface FittedContext {
  text: string;
  shown: ContextBlock[];
  offered: ContextBlock[];
}

/**
 * Joins the blocks into one text for the context, in order, so that the first blocks win the room.
 * A block that does not fit becomes its pointer in a list at the end. No block gives an empty text.
 */
export function fitContext(blocks: ContextBlock[], options: FitContextOptions): FittedContext {
  const parts: string[] = [];
  const pointers: ContextBlock[] = [];
  const shown: ContextBlock[] = [];
  const keys = new Set<string>();
  let used = 0;
  for (const block of blocks) {
    if (keys.has(block.key)) continue;
    keys.add(block.key);
    const cost = block.text.length + paragraphBreak;
    if (used + cost > options.budget.full) {
      pointers.push(block);
      continue;
    }
    parts.push(block.text);
    shown.push(block);
    used += cost;
  }
  const leftOut = leftOutList(pointers, { ...options, used });
  if (leftOut.text !== "") parts.push(leftOut.text);
  return { text: parts.join("\n\n"), shown, offered: leftOut.listed };
}
