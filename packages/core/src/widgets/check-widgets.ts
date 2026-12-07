import { findWidgetBlocks } from "./find-widget-blocks.ts";
import type { NoteProblem } from "../note/note-problem.ts";
import { parseQuestions } from "./parse-questions.ts";
import type { WidgetBlock } from "./find-widget-blocks.ts";

/** The note file's path relative to the repo root, put on each problem. */
export interface CheckWidgetsOptions {
  path: string;
}

interface CheckBlockOptions {
  block: WidgetBlock;
  path: string;
}

/**
 * Problems in the widget blocks of one note file, top to bottom. An unclosed block is an error and nothing
 * else; a closed `questions` block reports each `parseQuestions` problem; any other widget is a warning
 * that it shows as a code block.
 */
export function checkWidgets(content: string, options: CheckWidgetsOptions): NoteProblem[] {
  const problems: NoteProblem[] = [];
  for (const block of findWidgetBlocks(content)) {
    problems.push(...checkBlock({ block, path: options.path }));
  }
  return problems;
}

function checkBlock(options: CheckBlockOptions): NoteProblem[] {
  const { block, path } = options;
  const location = `line ${block.line}: zambil-${block.widget}`;
  if (!block.closed) {
    return [{ severity: "error", path, message: `${location} has no closing fence` }];
  }
  if (block.widget !== "questions") {
    return [
      {
        severity: "warning",
        path,
        message: `line ${block.line}: unknown widget zambil-${block.widget}, so it shows as a code block`,
      },
    ];
  }
  const parsed = parseQuestions(block.body);
  if (parsed.ok) return [];
  const problems: NoteProblem[] = [];
  for (const problem of parsed.error) {
    problems.push({ severity: "error", path, message: `${location}: ${problem}` });
  }
  return problems;
}
