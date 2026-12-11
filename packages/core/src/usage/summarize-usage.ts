import type { UsageEntry, UsageReason } from "./usage-entry.ts";
import type { Note } from "../note/note.ts";
import type { NoteSize } from "./note-size.ts";

/**
 * How one note was used: `uses` counts `load`, `named` and `hook` entries, `offers` counts `offer`
 * entries, `byReason` counts each reason (every reason has a key, `0` when none), and the latest `at` of
 * a use and of an offer, absent when there is none.
 */
export interface NoteUsage {
  uses: number;
  offers: number;
  byReason: Record<UsageReason, number>;
  lastUsedAt?: string;
  lastOfferedAt?: string;
}

/** The absolute root of the configuration repo whose entries count. */
export interface SummarizeUsageOptions {
  root: string;
}

/**
 * The usage of each note of one repo, keyed by the note name exactly as the entries write it. Entries
 * from other repos are ignored, and a name without entries has no key.
 */
export function summarizeUsage(
  entries: readonly UsageEntry[],
  options: SummarizeUsageOptions,
): Map<string, NoteUsage> {
  const usageByName = new Map<string, NoteUsage>();
  for (const entry of entries) {
    if (entry.repo !== options.root) continue;
    const usage = usageByName.get(entry.note) ?? emptyUsage();
    usageByName.set(entry.note, usage);
    usage.byReason[entry.reason] += 1;
    if (entry.reason === "offer") {
      usage.offers += 1;
      usage.lastOfferedAt = laterOf(usage.lastOfferedAt, { candidate: entry.at });
    } else {
      usage.uses += 1;
      usage.lastUsedAt = laterOf(usage.lastUsedAt, { candidate: entry.at });
    }
  }
  return usageByName;
}

function emptyUsage(): NoteUsage {
  return {
    uses: 0,
    offers: 0,
    byReason: { load: 0, named: 0, hook: 0, offer: 0 },
  };
}

interface LaterOfOptions {
  candidate: string;
}

/** The later of two ISO times by plain code-unit order. */
function laterOf(current: string | undefined, options: LaterOfOptions): string {
  const times = [current ?? "", options.candidate].toSorted();
  return times[1] ?? options.candidate;
}

/** One row of a stats table: the note, its usage (absent when never used or offered) and its size. */
export interface UsageRow {
  note: Note;
  usage: NoteUsage | undefined;
  size: NoteSize;
}

/** The usage of each note, from `summarizeUsage`, and the size of a note, from `noteSize` of what `zambil load` prints. */
export interface UsageRowsOptions {
  usage: ReadonlyMap<string, NoteUsage>;
  sizeOf: (note: Note) => NoteSize;
}

/**
 * One row per note, ordered by the latest use first and then by name and path. The input array is not
 * changed, and `sizeOf` is called once per note. Notes never used, including offered-only ones, come last.
 */
export function usageRows(notes: readonly Note[], options: UsageRowsOptions): UsageRow[] {
  const rows: UsageRow[] = [];
  for (const note of notes) {
    rows.push({ note, usage: options.usage.get(note.name), size: options.sizeOf(note) });
  }
  return rows.sort(compareRows);
}

function compareRows(first: UsageRow, second: UsageRow): number {
  const firstUsedAt = first.usage?.lastUsedAt ?? "";
  const secondUsedAt = second.usage?.lastUsedAt ?? "";
  return compareText(secondUsedAt, { other: firstUsedAt }) || compareByName(first, second);
}

function compareByName(first: UsageRow, second: UsageRow): number {
  const byName = first.note.name.localeCompare(second.note.name, "en", { sensitivity: "base" });
  return byName || compareText(first.note.path, { other: second.note.path });
}

interface CompareTextOptions {
  other: string;
}

/** Plain code-unit order: -1, 0 or 1. A row never used has `""`, which sorts it after every ISO time. */
function compareText(text: string, options: CompareTextOptions): number {
  return Number(text > options.other) - Number(text < options.other);
}
