import { summarizeUsage, usageRows } from "@zambil/core/summarize-usage";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { formatNoteSize } from "@zambil/core/note-size";
import type { HostUsage } from "../server/host-types.ts";
import type { Note } from "@zambil/core/note";
import { notePath } from "../server/route-notes.ts";
import { statsPage } from "./stats-page.ts";
import { usageLine } from "./usage-line.ts";

/** The repo as loaded now, the clock, and the usage log with how to measure a note. */
export interface UsageViewOptions {
  repo: ConfigurationRepo;
  now: Date;
  usage: HostUsage;
}

/** Body HTML of `/stats`: every note of the repo, the most recently used first. */
export function statsBody(options: UsageViewOptions): string {
  const { repo, now, usage } = options;
  const summary = summarizeUsage(usage.entries, { root: repo.root });
  function sizeOf(note: Note): ReturnType<HostUsage["sizeOf"]> {
    return usage.sizeOf(note, { repo });
  }
  const rows = usageRows(repo.notes, { usage: summary, sizeOf });
  return statsPage(rows, { now, hrefOf: notePath });
}

/** The note page's size and usage lines, as plain text. */
export interface NoteUsageText {
  size: string;
  usage: string;
}

/** What the note page says about the size of a note when loaded, and how the agent used it. */
export function noteUsageText(note: Note, options: UsageViewOptions): NoteUsageText {
  const { repo, now, usage } = options;
  const summary = summarizeUsage(usage.entries, { root: repo.root });
  const size = formatNoteSize(usage.sizeOf(note, { repo }));
  return { size: `${size} when loaded`, usage: usageLine(summary.get(note.name), { now }) };
}
