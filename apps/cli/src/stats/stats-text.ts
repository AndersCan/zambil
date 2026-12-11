import { formatColumns } from "../list/format-columns.ts";
import { usageAge } from "@zambil/core/usage-age";
import type { UsageRow } from "@zambil/core/summarize-usage";

/** The clock that ages are measured from. */
export interface StatsTextOptions {
  now: Date;
}

const HEADER: string[] = ["NAME", "USES", "OFFERS", "LAST USED", "WORDS", "TOKENS"];

/**
 * Prints the usage table of `zambil stats` for `rows`, in the order given, or `No notes.` when there are none.
 * Ages are measured from `options.now`; a row without usage shows zero uses and offers.
 */
export function statsText(rows: readonly UsageRow[], options: StatsTextOptions): string {
  if (rows.length === 0) {
    return "No notes.\n";
  }
  const table: string[][] = [HEADER];
  for (const row of rows) {
    table.push(statsCells(row, options));
  }
  return `${formatColumns(table)}\n`;
}

function statsCells(row: UsageRow, options: StatsTextOptions): string[] {
  const lastUsedAt = row.usage?.lastUsedAt;
  const lastUsed = lastUsedAt === undefined ? "never" : usageAge(lastUsedAt, options);
  return [
    row.note.name,
    String(row.usage?.uses ?? 0),
    String(row.usage?.offers ?? 0),
    lastUsed,
    String(row.size.words),
    `~${row.size.tokens}`,
  ];
}
