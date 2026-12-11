import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { notePath } from "../server/route-notes.ts";
import type { UsageEntry } from "@zambil/core/usage-entry";

/** The repo that the host serves. */
export interface UsedEventOptions {
  repo: Pick<ConfigurationRepo, "root" | "notes">;
}

/**
 * The server-sent event telling open pages that a note's content reached the agent, or `undefined`
 * when there is nothing to send: an offer, an entry from another repo, or no note whose name is
 * exactly `entry.note`. The first such note is used.
 */
export function usedEvent(entry: UsageEntry, options: UsedEventOptions): string | undefined {
  if (entry.reason === "offer") return undefined;
  if (entry.repo !== options.repo.root) return undefined;
  const note = options.repo.notes.find((candidate) => candidate.name === entry.note);
  if (note === undefined) return undefined;
  const usedPayload = JSON.stringify({
    name: note.name,
    href: notePath(note),
    reason: entry.reason,
  });
  return `event: used\ndata: ${usedPayload}\n\n`;
}
