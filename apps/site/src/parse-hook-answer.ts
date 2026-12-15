import { type Either, left, right } from "@zambil/core/either";
import { parseJson } from "@zambil/core/parse-json";

/** The context a Claude Code hook answer adds, from the JSON that `zambil hook` prints. */
export function parseHookAnswer(text: string): Either<string, string> {
  const answer = parseJson(text);
  const hasOutput = typeof answer === "object" && answer !== null && "hookSpecificOutput" in answer;
  if (!hasOutput) return left(`no hookSpecificOutput in ${text}`);
  const output = answer.hookSpecificOutput;
  const hasContext = typeof output === "object" && output !== null && "additionalContext" in output;
  if (!hasContext) return left(`no additionalContext in ${text}`);
  const context = output.additionalContext;
  return typeof context === "string"
    ? right(context)
    : left(`additionalContext is not text in ${text}`);
}
