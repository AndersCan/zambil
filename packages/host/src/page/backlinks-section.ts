import { noteItems } from "../nav/folder-page.ts";
import type { NoteSummary } from "../server/host-types.ts";

/**
 * The "Linked from" section under a note: `<section class="backlinks" aria-label="Linked from"><h2>Linked from</h2>`,
 * then the notes as `noteItems` lists them, or `<p>No notes link here.</p>` when there are none, then `</section>`.
 */
export function backlinksSection(notes: readonly NoteSummary[]): string {
  const list = notes.length === 0 ? "<p>No notes link here.</p>" : noteItems(notes);
  return `<section class="backlinks" aria-label="Linked from"><h2>Linked from</h2>${list}</section>`;
}
