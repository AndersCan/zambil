import { escapeHtml } from "../inline/escape-html.ts";
import type { NoteView } from "../server/host-types.ts";

/** Where the note's editor and rename form are, whether to show the saved notice and the hook hint after it, and the "Linked from" HTML (put in as is). */
export interface NotePageOptions {
  editHref: string;
  saved?: boolean | undefined;
  hint?: string | undefined;
  renameHref?: string | undefined;
  backlinks?: string | undefined;
}

/**
 * Body HTML of one note: the optional `<p class="notice">Saved.</p>`, the `note-actions` paragraph (Edit, then
 * Rename when set), `view.html` and `backlinks` in an `<article>`, beside an `<aside>` with the agent status
 * and text, path, hooks, triggers, expiry and problems (`none` when empty). All but those two HTML values is escaped.
 */
export function notePage(view: NoteView, options: NotePageOptions): string {
  const problemLines = view.problems.map((problem) => `${problem.severity}: ${problem.message}`);
  const notice = options.saved === true ? `<p class="notice" role="status">Saved.</p>\n` : "";
  const hint = options.saved === true && options.hint ? hintNotice(options.hint) : "";
  const rename = renameLink(options.renameHref);
  const backlinks = options.backlinks ?? "";
  return `${notice}${hint}<p class="note-actions"><a href="${escapeHtml(options.editHref)}">Edit</a>${rename}</p>
<div class="note">
<article>${view.html}${backlinks}</article>
<aside>
<p>path: ${escapeHtml(view.path)}</p>
<p>agent status: ${escapeHtml(view.agentStatus)}</p>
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

/** The hint after a save, as `zambil save` prints it: its lines are kept as they are. */
function hintNotice(hint: string): string {
  return `<pre class="notice" role="status">${escapeHtml(hint)}</pre>\n`;
}

function renderList(listedItems: string[]): string {
  if (listedItems.length === 0) {
    return "<p>none</p>";
  }
  const listItems = listedItems.map((listedItem) => `<li>${escapeHtml(listedItem)}</li>`);
  const joinedItems = listItems.join("");
  return `<ul>${joinedItems}</ul>`;
}

function renameLink(href: string | undefined): string {
  if (href === undefined) return "";
  return ` <a href="${escapeHtml(href)}">Rename</a>`;
}
