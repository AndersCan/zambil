import { isTargetShown, renderBlock, targetVersion } from "../context/render-block.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { ContextBlock } from "../context/fit-context.ts";
import { findNote } from "@zambil/core/find-note";
import { findRecalls } from "./find-recalls.ts";
import { nameKey } from "@zambil/core/index-names";
import type { Note } from "@zambil/core/note";
import { noteOffer } from "@zambil/core/note-tags";
import { parseLinkTarget } from "@zambil/core/parse-link-target";
import type { Recall } from "./find-recalls.ts";
import type { RenderWording } from "@zambil/core/render-wording";
/** The prompt as typed, the clock, the wording for the harness, and the sentence that tells how to find a note by name. */
export interface RecallBlocksOptions {
  prompt: string;
  now: Date;
  wording: RenderWording;
  findMore: string;
}

const reason = "z";

const namedTooLong =
  "You named this note, but it is too long for this context. Run the load command now and follow it before you answer.";

type RecallRepo = Pick<ConfigurationRepo, "root" | "names" | "notes">;

interface HintOptions {
  note: Note | undefined;
  wording: RenderWording;
  findMore: string;
}

/** A note that resolves but has no such heading or block points to the note, not to the list of names. */
function unresolvedHint(options: HintOptions): string {
  const { note } = options;
  const hint = note === undefined ? options.findMore : options.wording.openNote(note.name);
  return ` ${hint}`;
}

interface KeyOptions {
  note: Note | undefined;
}

/**
 * The key of a recall of a whole note is the note's own, so that a hook does not add the note again. A
 * part of a note or a name that resolves to no note keeps the hook note. So does an expired note, which
 * no hook adds anyway.
 */
function recallKey(recall: Recall, options: KeyOptions): string {
  const { note } = options;
  const isWholeNote = note !== undefined && !recall.target.includes("#");
  return isWholeNote ? nameKey(note.name) : `z:${nameKey(recall.target)}`;
}

interface RecallBlockOptions extends RecallBlocksOptions {
  repo: RecallRepo;
}

function recallBlock(recall: Recall, options: RecallBlockOptions): ContextBlock {
  const { repo, now, wording, findMore } = options;
  const lookup = findNote(repo, { name: parseLinkTarget(`[[${recall.target}]]`) });
  const note = lookup.kind === "found" ? lookup.note : undefined;
  const target = { target: recall.target, now, wording };
  const hint = unresolvedHint({ note, wording, findMore });
  const text = renderBlock(repo, { ...target, reason, unresolvedHint: hint });
  const load = wording.loadCommand(recall.target);
  const named = note === undefined ? {} : { request: namedTooLong };
  const offer = { name: recall.target, reason, load, ...named };
  const pointer = noteOffer(note, offer);
  const version = targetVersion(repo, target);
  const block: ContextBlock = {
    key: recallKey(recall, { note }),
    form: "content",
    text,
    pointer,
    version,
  };
  if (note !== undefined) {
    block.shortPointer = noteOffer(note, { ...offer, omitDescription: true });
  }
  if (note !== undefined && isTargetShown(repo, target)) {
    block.use = { note: note.name, reason: "named" };
  }
  return block;
}

/** The block of each `z:<name>` of the prompt. The prompt stays as typed, and this text goes next to it. */
export function recallBlocks(repo: RecallRepo, options: RecallBlocksOptions): ContextBlock[] {
  return findRecalls(options.prompt).map((recall) => recallBlock(recall, { ...options, repo }));
}
