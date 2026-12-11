import type { Note } from "@zambil/core/note";
import type { NoteUsage, UsageRow } from "@zambil/core/summarize-usage";
import { usageAge } from "@zambil/core/usage-age";
import { escapeHtml } from "../inline/escape-html.ts";

/** The clock that ages are measured from, and the href of a note's page. */
export interface StatsPageOptions {
  now: Date;
  hrefOf: (note: Note) => string;
}

const STATS_TABLE_HEAD =
  '<table class="stats"><thead><tr><th>Note</th><th>Uses</th><th>Offers</th><th>Last used</th><th>Words</th><th>Tokens</th></tr></thead><tbody>';
const STATS_TABLE_END = "</tbody></table>";

/**
 * Body HTML of `/stats`: a summary paragraph, then a table with one row per note in the order given.
 * Callers pass rows already ordered by `usageRows`, and `hrefOf` returns an unescaped href; names and hrefs are escaped here.
 */
export function statsPage(rows: readonly UsageRow[], options: StatsPageOptions): string {
  if (rows.length === 0) return "<p>No notes.</p>";
  let body = "";
  for (const row of rows) {
    body += statsRow(row, options);
  }
  return `${statsSummary(rows)}\n${STATS_TABLE_HEAD}${body}${STATS_TABLE_END}`;
}

function statsSummary(rows: readonly UsageRow[]): string {
  let used = 0;
  let offered = 0;
  for (const row of rows) {
    if ((row.usage?.uses ?? 0) > 0) used += 1;
    if ((row.usage?.offers ?? 0) > 0) offered += 1;
  }
  const noun = rows.length === 1 ? "note" : "notes";
  return `<p class="stats-summary">${rows.length} ${noun}, ${used} used, ${offered} offered.</p>`;
}

function statsRow(row: UsageRow, options: StatsPageOptions): string {
  const href = escapeHtml(options.hrefOf(row.note));
  const name = escapeHtml(row.note.name);
  const uses = row.usage?.uses ?? 0;
  const offers = row.usage?.offers ?? 0;
  const last = lastUsedCell(row.usage, options.now);
  return `<tr><td><a href="${href}">${name}</a></td><td>${uses}</td><td>${offers}</td><td>${last}</td><td>${row.size.words}</td><td>~${row.size.tokens}</td></tr>`;
}

function lastUsedCell(usage: NoteUsage | undefined, now: Date): string {
  if (usage?.lastUsedAt === undefined) return "never";
  return usageAge(usage.lastUsedAt, { now });
}
