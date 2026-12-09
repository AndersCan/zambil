import type { MatchedText } from "@zambil/embed/score-notes";

/** What the text that matched is: `description`, `trigger "<text>"`, `name`, or `alias "<text>"`. */
export function describeMatched(matched: MatchedText): string {
  if (matched.kind === "description" || matched.kind === "name") return matched.kind;
  return `${matched.kind} "${matched.text}"`;
}
