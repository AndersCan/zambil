import { escapeHtml } from "../inline/escape-html.ts";
import type { NoteView } from "../server/host-types.ts";

/**
 * Body HTML of one note: `view.html` in an `<article>`, beside an `<aside>` with the agent status and
 * text (in a `<pre>`), the path, hooks, triggers and expiry, and each problem as `severity: message`.
 * An empty list shows `none`. Every value but `view.html` is escaped.
 */
export function notePage(view: NoteView): string {
  const problemLines = view.problems.map((problem) => `${problem.severity}: ${problem.message}`);
  return `<div class="note">
<article>${view.html}</article>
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

function renderList(listedItems: string[]): string {
  if (listedItems.length === 0) {
    return "<p>none</p>";
  }
  const listItems = listedItems.map((listedItem) => `<li>${escapeHtml(listedItem)}</li>`);
  const joinedItems = listItems.join("");
  return `<ul>${joinedItems}</ul>`;
}
