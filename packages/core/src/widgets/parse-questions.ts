import { left, right } from "../either.ts";
import { load, YAMLException } from "js-yaml";
import type { Either } from "../either.ts";
import type { Question } from "./question.ts";

const KNOWN_KEYS = ["id", "ask", "options", "recommend", "answer"];
const ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

interface ItemCheckOptions {
  item: Record<string, unknown>;
  seenIds: Set<string>;
}

interface PickProblemsOptions {
  item: Record<string, unknown>;
  choices: string[];
}

interface PickProblemOptions {
  name: string;
  value: unknown;
  choices: string[];
}

interface OptionOfOptions {
  value: unknown;
  choices: string[];
}

/**
 * Reads the YAML body of a `zambil-questions` block into its questions, or every problem found, each
 * prefixed with its question number. Problems come per question in rule order. A `recommend` or
 * `answer` that is null or omitted is left out of the question; an `answer` of `""` is left out too,
 * since it means the question is open. A `recommend` of `""` is not an option, so it is a problem.
 */
export function parseQuestions(body: string): Either<string[], Question[]> {
  const loaded = loadBody(body);
  if (!loaded.ok) return left([`not valid YAML: ${loaded.error}`]);
  const entries = loaded.value;
  if (!Array.isArray(entries)) return left(["the body must be a list of questions"]);
  const problems: string[] = [];
  const questions: Question[] = [];
  const seenIds = new Set<string>();
  for (const [index, item] of entries.entries()) {
    const number = index + 1;
    if (!isMapping(item)) {
      problems.push(`question ${number}: must be a mapping`);
      continue;
    }
    const checked = checkItem({ item, seenIds });
    if (checked.ok) {
      questions.push(checked.value);
    } else {
      for (const problem of checked.error) problems.push(`question ${number}: ${problem}`);
    }
  }
  return problems.length > 0 ? left(problems) : right(questions);
}

function loadBody(body: string): Either<string, unknown> {
  if (body.trim() === "") return right(undefined);
  try {
    return right(load(body));
  } catch (error: unknown) {
    return left(error instanceof YAMLException ? error.reason : String(error));
  }
}

function checkItem(options: ItemCheckOptions): Either<string[], Question> {
  const { item, seenIds } = options;
  const problems: string[] = [];
  const id = validId(item.id);
  if (id === undefined) {
    problems.push("id must be lowercase letters, digits and -");
  } else if (seenIds.has(id)) {
    problems.push(`id "${id}" is used twice`);
  } else {
    seenIds.add(id);
  }
  const ask = readAsk(item.ask);
  if (ask === undefined) problems.push("ask must be text");
  const choices = readChoices(item.options);
  if (choices === undefined) {
    problems.push(optionsProblem(item.options));
  } else {
    const repeated = firstRepeat(choices);
    if (repeated !== undefined) problems.push(`option "${repeated}" is listed twice`);
    problems.push(...pickProblems({ item, choices }));
  }
  for (const key of Object.keys(item)) {
    if (!KNOWN_KEYS.includes(key)) problems.push(`unknown key "${key}"`);
  }
  const missingPart = id === undefined || ask === undefined || choices === undefined;
  if (problems.length > 0 || missingPart) return left(problems);
  const question: Question = { id, ask, options: choices };
  const recommend = optionOf({ value: item.recommend, choices });
  if (recommend !== undefined) question.recommend = recommend;
  const answer = optionOf({ value: item.answer, choices });
  if (answer !== undefined) question.answer = answer;
  return right(question);
}

function pickProblems(options: PickProblemsOptions): string[] {
  const { item, choices } = options;
  const problems: string[] = [];
  const recommendGiven = !isAbsent(item.recommend);
  if (recommendGiven && optionOf({ value: item.recommend, choices }) === undefined) {
    problems.push(pickProblem({ name: "recommend", value: item.recommend, choices }));
  }
  const answerGiven = !isAbsent(item.answer) && item.answer !== "";
  if (answerGiven && optionOf({ value: item.answer, choices }) === undefined) {
    problems.push(pickProblem({ name: "answer", value: item.answer, choices }));
  }
  return problems;
}

function pickProblem(options: PickProblemOptions): string {
  const { name, value, choices } = options;
  const scalar = typeof value === "number" || typeof value === "boolean";
  if (scalar && choices.includes(String(value))) {
    return `${name} must be quoted text, as in "${String(value)}"`;
  }
  return `${name} must be one of the options`;
}

function isMapping(value: unknown): value is Record<string, unknown> {
  return value instanceof Object && !Array.isArray(value);
}

function isAbsent(value: unknown): boolean {
  return value === undefined || value === null;
}

function validId(value: unknown): string | undefined {
  return typeof value === "string" && ID_PATTERN.test(value) ? value : undefined;
}

function readAsk(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

function readChoices(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length < 2) return undefined;
  const choices: string[] = [];
  for (const entry of value) {
    const text = choiceText(entry);
    if (text === undefined) return undefined;
    choices.push(text);
  }
  return choices;
}

function optionsProblem(value: unknown): string {
  if (!Array.isArray(value)) return "options must list at least two choices";
  const hasNonText = value.some((entry) => typeof entry !== "string");
  if (hasNonText) {
    return 'options must be text: quote a number or other value, as in "1"';
  }
  return "options must list at least two choices";
}

function choiceText(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  return undefined;
}

function firstRepeat(choices: string[]): string | undefined {
  const seen = new Set<string>();
  for (const choice of choices) {
    if (seen.has(choice)) return choice;
    seen.add(choice);
  }
  return undefined;
}

function optionOf(options: OptionOfOptions): string | undefined {
  const { value, choices } = options;
  const text = choiceText(value);
  if (text === undefined || text === "") return undefined;
  return choices.includes(text) ? text : undefined;
}
