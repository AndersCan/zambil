import { escapeHtml } from "../inline/escape-html.ts";
import { findWidgetBlocks } from "@zambil/core/find-widget-blocks";
import { parseQuestions } from "@zambil/core/parse-questions";
import { questionsForm } from "./questions-form.ts";

/** The note file's whole text, frontmatter included. */
export interface InsertWidgetsOptions {
  content: string;
}

interface FindPreOptions {
  html: string;
  from: number;
  escapedBody: string;
}

const questionsPrePattern =
  /<pre class="zambil-widget" data-widget="zambil-questions"><code>([\s\S]*?)<\/code><\/pre>/g;

/**
 * Puts widgets into rendered note HTML. Each closed `questions` block that `findWidgetBlocks` finds in
 * `options.content`, in order, whose body parses, replaces the next widget `<pre>` whose escaped code equals
 * its escaped body with its `questionsForm`. Every other `<pre>` and all other HTML stay unchanged.
 */
export function insertWidgets(html: string, options: InsertWidgetsOptions): string {
  let output = "";
  let cursor = 0;
  for (const block of findWidgetBlocks(options.content)) {
    if (!block.closed || block.widget !== "questions") continue;
    const parsed = parseQuestions(block.body);
    if (!parsed.ok) continue;
    const match = findNextPre({ html, from: cursor, escapedBody: escapeHtml(block.body) });
    if (match === undefined) continue;
    output += html.slice(cursor, match.index);
    output += questionsForm(parsed.value, { line: block.line });
    cursor = match.index + match[0].length;
  }
  return output + html.slice(cursor);
}

function findNextPre(options: FindPreOptions): RegExpExecArray | undefined {
  const pattern = new RegExp(questionsPrePattern.source, "g");
  pattern.lastIndex = options.from;
  let match = pattern.exec(options.html);
  while (match !== null && match[1] !== options.escapedBody) {
    match = pattern.exec(options.html);
  }
  return match ?? undefined;
}
