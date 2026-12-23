import type { DiffLine } from "@zambil/core/line-diff";
import { escapeHtml } from "../inline/escape-html.ts";
import { isNever } from "@zambil/core/is-never";

/**
 * HTML for a diff, one escaped `<span>` per line, joined with `\n`, inside `<pre class="diff">`. Removed
 * lines get a `- ` prefix, added lines `+ `, same lines two spaces. No lines give `<p>No changes.</p>`.
 */
export function renderDiff(lines: readonly DiffLine[]): string {
  if (lines.length === 0) {
    return "<p>No changes.</p>";
  }
  const rendered: string[] = [];
  for (const line of lines) {
    rendered.push(renderLine(line));
  }
  const spans = rendered.join("\n");
  return `<pre class="diff">${spans}</pre>`;
}

function renderLine(line: DiffLine): string {
  const text = escapeHtml(line.text);
  switch (line.kind) {
    case "same":
      return `<span class="same">  ${text}</span>`;
    case "removed":
      return `<span class="removed">- ${text}</span>`;
    case "added":
      return `<span class="added">+ ${text}</span>`;
    default:
      return isNever(line.kind);
  }
}
