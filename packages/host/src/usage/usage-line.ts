import type { NoteUsage } from "@zambil/core/summarize-usage";
import { usageAge } from "@zambil/core/usage-age";

/** The clock that the age is measured from. */
export interface UsageLineOptions {
  now: Date;
}

interface CountWithNounOptions {
  noun: string;
}

const USE_REASONS: readonly (keyof NoteUsage["byReason"])[] = ["load", "named", "hook"];

/**
 * The note page's usage line, plain text for the page to escape. `undefined` usage reads
 * `never used or offered`; otherwise the line gives uses with their reasons, offers, and the age of the
 * last use, each part only when it applies.
 */
export function usageLine(usage: NoteUsage | undefined, options: UsageLineOptions): string {
  if (usage === undefined) return "never used or offered";
  const parts = [usedPart(usage)];
  if (usage.offers > 0) parts.push(`offered ${countWithNoun(usage.offers, { noun: "time" })}`);
  if (usage.lastUsedAt !== undefined) {
    const age = usageAge(usage.lastUsedAt, { now: options.now });
    parts.push(`last used ${age}`);
  }
  return parts.join(", ");
}

function usedPart(usage: NoteUsage): string {
  const head = `used ${countWithNoun(usage.uses, { noun: "time" })}`;
  if (usage.uses === 0) return head;
  const reasons: string[] = [];
  for (const reason of USE_REASONS) {
    const count = usage.byReason[reason];
    if (count > 0) reasons.push(`${reason} ${count}`);
  }
  const list = reasons.join(", ");
  return `${head} (${list})`;
}

function countWithNoun(count: number, options: CountWithNounOptions): string {
  const word = count === 1 ? options.noun : `${options.noun}s`;
  return `${count} ${word}`;
}
