import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { ContextBlock } from "../context/fit-context.ts";
import { findNote } from "@zambil/core/find-note";
import { findRecalls } from "../recall/find-recalls.ts";
import { isScoped } from "@zambil/core/applies-in-place";
import { nameKey } from "@zambil/core/index-names";
import type { Note } from "@zambil/core/note";
import { noteOffer } from "@zambil/core/note-tags";
import { noteVersion } from "../session/shown-notes.ts";
import { parseLinkTarget } from "@zambil/core/parse-link-target";
import { renderNote } from "@zambil/core/render-note";
import type { RenderWording } from "@zambil/core/render-wording";
/** The notes that matched the prompt, best first, the prompt as typed, the clock and the wording. */
export interface SimilarOffersOptions {
  notes: Note[];
  prompt: string;
  now: Date;
  wording: RenderWording;
}

type OfferRepo = Pick<ConfigurationRepo, "root" | "names" | "notes">;

/** A note of this hook is in the context for the whole session, so a match does not offer it. */
const sessionHook = "session-start";

const reason = "match";

interface RecalledOptions {
  prompt: string;
}

/** Each note that the prompt names with `z:<name>`, also in part, so that a match does not offer it. */
function recalledNotes(repo: OfferRepo, options: RecalledOptions): Set<string> {
  const keys = new Set<string>();
  for (const recall of findRecalls(options.prompt)) {
    const lookup = findNote(repo, { name: parseLinkTarget(`[[${recall.target}]]`) });
    if (lookup.kind === "found") keys.add(nameKey(lookup.note.name));
  }
  return keys;
}

/**
 * The offer of each note that is similar to the prompt: its description and the command that loads it,
 * never its content. A note that the prompt names, or that `session-start` adds, is left out.
 */
export function similarOffers(repo: OfferRepo, options: SimilarOffersOptions): ContextBlock[] {
  const { now, wording } = options;
  const recalled = recalledNotes(repo, options);
  const blocks: ContextBlock[] = [];
  for (const note of options.notes) {
    const key = nameKey(note.name);
    const isInSession = note.hooks.includes(sessionHook) && !isScoped(note);
    if (recalled.has(key) || isInSession) continue;
    const rendered = renderNote(repo, { target: note.name, now, wording });
    if (rendered.status !== "shown") continue;
    const load = wording.loadCommand(note.name);
    const offer = noteOffer(note, { name: note.name, reason, load });
    const version = noteVersion(rendered.text);
    const use = { note: note.name, reason: "offer" } as const;
    blocks.push({ key, form: "offer", text: offer, pointer: offer, version, use });
  }
  return blocks;
}
