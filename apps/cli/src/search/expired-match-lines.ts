import type { NoteScore } from "@zambil/embed/score-notes";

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
    const load = `zambil load ${name}`;
    lines.push(
      `${name} also matches (${scoreText}), but it expired on ${expired}. Run \`${load}\` to see how to update it.`,
    );
  }
  return lines;
}
