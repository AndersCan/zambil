import { left, right } from "@zambil/core/either";
import type { Either } from "@zambil/core/either";
import type { HookName } from "@zambil/core/harness";
import { splitFrontmatter } from "@zambil/core/split-frontmatter";

/** The new-note form's description (`""` for none) and the hooks ticked on it. */
export interface NewNoteTextOptions {
  description: string;
  hooks: readonly HookName[];
}

const descriptionError =
  "Give the description in the form or in the frontmatter of the text, not both.";
const hooksError = "Give the hooks in the form or in the frontmatter of the text, not both.";

function hooksLine(hooks: readonly HookName[]): string {
  const names: string[] = [];
  for (const hook of hooks) names.push(JSON.stringify(hook));
  const list = names.join(", ");
  return `hooks: [${list}]\n`;
}

/**
 * Writes the form's description and hooks as frontmatter before `body`, or gives `body` unchanged when both are
 * empty. A body that already has frontmatter cannot take them: the result is a left, never a merged block.
 */
export function newNoteText(body: string, options: NewNoteTextOptions): Either<string, string> {
  const description = options.description.trim();
  if (description === "" && options.hooks.length === 0) return right(body);
  if (splitFrontmatter(body).frontmatter !== undefined) {
    if (description !== "") return left(descriptionError);
    return left(hooksError);
  }
  let frontmatter = "---\n";
  if (description !== "") frontmatter += `description: ${JSON.stringify(description)}\n`;
  if (options.hooks.length > 0) frontmatter += hooksLine(options.hooks);
  return right(`${frontmatter}---\n${body}`);
}
