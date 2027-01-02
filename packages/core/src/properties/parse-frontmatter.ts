import {
  CORE_SCHEMA,
  NOT_RESOLVED,
  defineScalarTag,
  floatCoreTag,
  intCoreTag,
  loadAll,
} from "js-yaml";
import type { ScalarTagDefinition } from "js-yaml";
import { left, right } from "../either.ts";
import { asRecord } from "../as-record.ts";
import type { Either } from "../either.ts";
import { describeError } from "../describe-error.ts";

/**
 * A plain number that would print differently keeps the text you wrote: `1.10` stays `1.10`, not
 * `1.1`. Explicit tags such as `!!int` still give the number.
 */
function keepWrittenText(tag: ScalarTagDefinition<number>): ScalarTagDefinition<number | string> {
  return defineScalarTag(tag.tagName, {
    ...tag,
    resolve(source, isExplicit, tagName) {
      const value = tag.resolve(source, isExplicit, tagName);
      if (isExplicit || value === NOT_RESOLVED || String(value) === source) return value;
      return source;
    },
  });
}

const FRONTMATTER_SCHEMA = CORE_SCHEMA.withTags(
  keepWrittenText(intCoreTag),
  keepWrittenText(floatCoreTag),
);

function unsafeLoadYaml(yaml: string): unknown[] {
  return loadAll(yaml, { schema: FRONTMATTER_SCHEMA });
}

function describeYamlError(error: unknown): string {
  const message = describeError(error);
  return message.split("\n")[0] ?? message;
}

/**
 * Reads frontmatter YAML into its properties. The core schema keeps dates as text, so `expires` keeps
 * the local time that Obsidian writes. An empty block has no properties.
 */
export function parseFrontmatter(yaml: string): Either<string, Record<string, unknown>> {
  let documents: unknown[];
  try {
    documents = unsafeLoadYaml(yaml);
  } catch (error: unknown) {
    return left(`the frontmatter is not valid YAML: ${describeYamlError(error)}`);
  }
  const [document] = documents;
  if (documents.length === 0 || document === null) return right({});
  const properties = asRecord(document);
  if (properties === undefined || documents.length > 1) {
    return left("the frontmatter is not a list of properties");
  }
  return right(properties);
}
