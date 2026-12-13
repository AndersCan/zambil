import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { findNote } from "@zambil/core/find-note";
import { parseTargetInRepo } from "@zambil/core/parse-wikilink-target";
import type { UsageEntry } from "@zambil/core/usage-entry";

/** What `zambil load` was given, and the clock. */
export interface LoadUsageOptions {
  target: string;
  now: Date;
}

/**
 * The usage entry for a `zambil load` whose note was found; `undefined` when the note is missing or
 * ambiguous. Only the target's note is counted, never the notes it embeds.
 */
export function loadUsage(
  repo: Pick<ConfigurationRepo, "root" | "names">,
  options: LoadUsageOptions,
): UsageEntry | undefined {
  const lookup = findNote(repo, { name: parseTargetInRepo(options.target, repo).name });
  if (lookup.kind !== "found") return undefined;
  return {
    at: options.now.toISOString(),
    repo: repo.root,
    note: lookup.note.name,
    reason: "load",
  };
}
