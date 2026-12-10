import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { isExpired } from "@zambil/core/is-expired";
import type { NoteScore } from "@zambil/embed/score-notes";
import type { NoteSearch } from "@zambil/embed/open-note-search";
import { quoteArgument } from "@zambil/core/quote-argument";

/** Searches the repo's notes for the text, as the note search does. */
export type SearchNotes = NoteSearch["search"];

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** The date of a moment in local time, as `YYYY-MM-DD`. */
function formatDate(time: Date): string {
  const year = time.getFullYear();
  const month = pad(time.getMonth() + 1);
  const day = pad(time.getDate());
  return `${year}-${month}-${day}`;
}

/** One line for each expired note that would match, with its score and the date it expired. */
export function expiredMatchLines(matches: NoteScore[]): string[] {
  const lines: string[] = [];
  for (const { note, score } of matches) {
    if (note.expiry.kind !== "at") continue;
    const name = note.name;
    const scoreText = score.toFixed(2);
    const expired = formatDate(note.expiry.time);
    const load = `zambil load ${quoteArgument(name)}`;
    lines.push(
      `${name} also matches (${scoreText}), but it expired on ${expired}. Run \`${load}\` to see how to update it.`,
    );
  }
  return lines;
}

/** The repo, the text, and the moment that decides which notes are expired. */
export interface ExpiredLinesOptions {
  repo: ConfigurationRepo;
  text: string;
  now: Date;
}

/**
 * The lines for the expired notes of the repo that would match the text. They are scored with a moment
 * before any expiry. The hint is extra, so a failed search gives no lines.
 */
export async function expiredLinesFor(
  search: SearchNotes,
  options: ExpiredLinesOptions,
): Promise<string[]> {
  const expiredNotes = options.repo.notes.filter((note) => isExpired(note, { now: options.now }));
  if (expiredNotes.length === 0) return [];
  const result = await search(
    { ...options.repo, notes: expiredNotes },
    { text: options.text, now: new Date(0) },
  );
  return result.ok ? expiredMatchLines(result.value.matches) : [];
}
