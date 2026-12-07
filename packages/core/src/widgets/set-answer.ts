import { left, right } from "../either.ts";
import type { Either } from "../either.ts";
import { findWidgetBlocks } from "./find-widget-blocks.ts";
import { load } from "js-yaml";
import { parseQuestions } from "./parse-questions.ts";

/** The opening fence's 1-based line, the question's id, and the option to save as its answer. */
export interface SetAnswerOptions {
  line: number;
  id: string;
  answer: string;
}

interface FindQuestionOptions {
  lines: string[];
  from: number;
  to: number;
  id: string;
}

interface WriteAnswerOptions {
  lines: string[];
  start: number;
  end: number;
  answer: string;
  eol: string;
}

interface RemoveBodyOptions {
  lines: string[];
  index: number;
  end: number;
  indent: number;
  answerLine: string;
}

const plainAnswerPattern = /^[A-Za-z0-9][A-Za-z0-9 ._/()-]*$/;
const blockScalarPattern = /^\s*[|>][-+0-9]*\s*(#.*)?$/;

/**
 * Writes `answer` into question `id` of the `zambil-questions` block that opens on `line` (1-based) and
 * returns the whole note; every other byte is kept. The answer must be one of the question's options,
 * the block must have its closing fence, and the question must start with a top-level `- id:` line, or
 * the call returns the reason as an error. The answer is written bare only when it reads back unchanged
 * as YAML, and as a JSON string otherwise.
 */
export function setAnswer(content: string, options: SetAnswerOptions): Either<string, string> {
  const block = findWidgetBlocks(content).find(
    (candidate) => candidate.widget === "questions" && candidate.line === options.line,
  );
  if (block === undefined) {
    return left(`no zambil-questions block starts on line ${options.line}`);
  }
  if (!block.closed) {
    return left(`the zambil-questions block on line ${options.line} has no closing fence`);
  }
  const parsed = parseQuestions(block.body);
  if (!parsed.ok) {
    const [firstProblem = ""] = parsed.error;
    return left(`the block has problems: ${firstProblem}`);
  }
  const question = parsed.value.find((candidate) => candidate.id === options.id);
  if (question === undefined) {
    return left(`no question "${options.id}"`);
  }
  if (!question.options.includes(options.answer)) {
    return left(`"${options.answer}" is not an option of "${options.id}"`);
  }
  const lines = content.split("\n");
  const bodyEnd = block.line + block.body.split("\n").length;
  const start = findQuestionStart({ lines, from: block.line, to: bodyEnd, id: options.id });
  if (start === undefined) {
    return left(`question "${options.id}" does not start with "- id:", so edit the note by hand`);
  }
  const eol = (lines[start] ?? "").endsWith("\r") ? "\r" : "";
  writeAnswer({ lines, start, end: bodyEnd, answer: options.answer, eol });
  return right(lines.join("\n"));
}

function findQuestionStart(options: FindQuestionOptions): number | undefined {
  const { lines, from, to, id } = options;
  const region = lines.slice(from, to);
  const itemIndent = topLevelIndent(region);
  const offset = region.findIndex(
    (line) => leadingSpaces(line) === itemIndent && questionIdOn(line) === id,
  );
  return offset === -1 ? undefined : from + offset;
}

/** The indent of the first list item: the first line that is neither blank nor a comment. */
function topLevelIndent(region: string[]): number {
  const first = region.find((line) => !isBlankOrComment(line));
  return first === undefined ? 0 : leadingSpaces(first);
}

function questionIdOn(line: string): string | undefined {
  const written = /^ *- id: (.*)$/.exec(line.trimEnd())?.[1];
  if (written === undefined) return undefined;
  return /^(['"])(.*)\1$/.exec(written)?.[2] ?? written;
}

function writeAnswer(options: WriteAnswerOptions): void {
  const { lines, start, end, answer, eol } = options;
  const indent = " ".repeat(leadingSpaces(lines[start] ?? ""));
  const answerPrefix = `${indent}  answer:`;
  const answerText = `${answerPrefix} ${answerValue(answer)}${eol}`;
  let last = start;
  for (let index = start + 1; index < end; index += 1) {
    const line = lines[index] ?? "";
    if (isBlankOrComment(line)) continue;
    if (leadingSpaces(line) <= indent.length) break;
    if (line.startsWith(answerPrefix)) {
      lines[index] = answerText;
      removeBlockScalarBody({ lines, index, end, indent: indent.length, answerLine: line });
      return;
    }
    last = index;
  }
  lines.splice(last + 1, 0, answerText);
}

/**
 * When the replaced answer line opens a block scalar (`answer: |`, `>-` and so on), its continuation
 * lines are deeper than the question's keys; they are removed with it, up to the next key or item.
 */
function removeBlockScalarBody(options: RemoveBodyOptions): void {
  const { lines, index, end, indent, answerLine } = options;
  if (!blockScalarPattern.test(answerLine.slice(answerLine.indexOf(":") + 1))) return;
  let lastDeeper = index;
  for (let next = index + 1; next < end; next += 1) {
    const line = lines[next] ?? "";
    if (line.trim() === "") continue;
    if (leadingSpaces(line) <= indent + 2) break;
    lastDeeper = next;
  }
  lines.splice(index + 1, lastDeeper - index);
}

function answerValue(answer: string): string {
  const isPlain = plainAnswerPattern.test(answer) && load(answer) === answer;
  return isPlain ? answer : JSON.stringify(answer);
}

function isBlankOrComment(line: string): boolean {
  const trimmed = line.trimStart();
  return trimmed === "" || trimmed.startsWith("#");
}

function leadingSpaces(line: string): number {
  return line.length - line.trimStart().length;
}
