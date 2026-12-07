import { escapeHtml } from "../inline/escape-html.ts";
import type { Question } from "@zambil/core/question";

/** The 1-based line of the block's opening fence, which makes its field names unique on the page. */
export interface QuestionsFormOptions {
  line: number;
}

interface OptionContext {
  line: number;
  question: Question;
}

/**
 * Read-only HTML for a `zambil-questions` block: per question a disabled `<fieldset>` with the `ask`
 * as legend and a radio per option named `q<line>-<id>`, the answer checked and the recommended
 * option marked `(recommended)`. Every value, attributes too, is escaped.
 */
export function questionsForm(
  questions: readonly Question[],
  options: QuestionsFormOptions,
): string {
  let rendered = "";
  for (const question of questions) {
    rendered += renderQuestion(question, options);
  }
  return rendered;
}

function renderQuestion(question: Question, options: QuestionsFormOptions): string {
  const context = { line: options.line, question };
  let optionMarkup = "";
  for (const option of question.options) {
    optionMarkup += renderOption(option, context);
  }
  return `<fieldset class="question" disabled><legend>${escapeHtml(question.ask)}</legend>${optionMarkup}</fieldset>`;
}

function renderOption(option: string, context: OptionContext): string {
  const { line, question } = context;
  const name = escapeHtml(`q${line}-${question.id}`);
  const checked = option === question.answer ? " checked" : "";
  const recommendedMark =
    option === question.recommend ? ' <span class="recommended">(recommended)</span>' : "";
  return `<label><input type="radio" name="${name}" value="${escapeHtml(option)}"${checked}> ${escapeHtml(option)}${recommendedMark}</label>`;
}
