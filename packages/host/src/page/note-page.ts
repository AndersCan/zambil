import { escapeHtml } from "../inline/escape-html.ts";
import type { NoteUsageText } from "../usage/route-stats.ts";
import type { NoteView } from "../server/host-types.ts";

/** Where the note's editor and rename form are, whether to show the saved notice, and the "Linked from" HTML (put in as is). */
export interface NotePageOptions {
  editHref: string;
  saved?: boolean | undefined;
  /** Lines that follow the saved notice: what the note's hooks need, from the caller. Shown only with the notice. */
  hint?: string | undefined;
  renameHref?: string | undefined;
  backlinks?: string | undefined;
  usage?: NoteUsageText | undefined;
}

/**
 * Body HTML of one note: the optional `<p class="notice">Saved.</p>`, the `note-actions` paragraph (Edit, then
 * Rename when set), `view.html` and `backlinks` in an `<article>`, beside an `<aside>` with the agent status
 * and text, path, size and usage when given, hooks, triggers, expiry and problems (`none` when empty). All but those two HTML values is escaped.
 */
export function notePage(view: NoteView, options: NotePageOptions): string {
  const problemLines = view.problems.map((problem) => `${problem.severity}: ${problem.message}`);
  let hint = "";
  for (const line of (options.hint ?? "").split("\n")) {
    if (line !== "") hint += `<p>${escapeHtml(line)}</p>\n`;
  }
  const notice =
    options.saved === true ? `<p class="notice" role="status">Saved.</p>\n${hint}` : "";
  const rename = renameLink(options.renameHref);
  const backlinks = options.backlinks ?? "";
  return `${notice}<p class="note-actions"><a href="${escapeHtml(options.editHref)}">Edit</a>${rename}</p>
<div class="note">
<article>${view.html}${backlinks}</article>
<aside>
<p>path: ${escapeHtml(view.path)}</p>
${usageLines(options.usage)}<p>agent status: ${escapeHtml(view.agentStatus)}</p>
<pre>${escapeHtml(view.agentText)}</pre>
<h2>hooks</h2>
${renderList(view.hooks)}
<h2>triggers</h2>
${renderList(view.triggers)}
<p>expiry: ${escapeHtml(view.expiry)}</p>
<h2>problems</h2>
${renderList(problemLines)}
</aside>
</div>`;
}

function renderList(listedItems: string[]): string {
  if (listedItems.length === 0) {
    return "<p>none</p>";
  }
  const listItems = listedItems.map((listedItem) => `<li>${escapeHtml(listedItem)}</li>`);
  const joinedItems = listItems.join("");
  return `<ul>${joinedItems}</ul>`;
}

/** The size and usage lines, escaped, or nothing when the host has no usage log. */
function usageLines(usage: NoteUsageText | undefined): string {
  if (usage === undefined) return "";
  return `<p>size: ${escapeHtml(usage.size)}</p>\n<p>usage: ${escapeHtml(usage.usage)}</p>\n`;
}

function renameLink(href: string | undefined): string {
  if (href === undefined) return "";
  return ` <a href="${escapeHtml(href)}">Rename</a>`;
}
