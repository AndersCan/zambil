const diskModules = new Set(["fs", "fs/promises", "os", "child_process"]);

/**
 * A value import at the start of a line (not `import type` or `export type`) from a module that
 * reaches the disk or a process, or a `require("…")` / `import("…")` call anywhere in code.
 */
const diskImport =
  /^[ \t]*(?:import|export)(?!\s+type\b)(?:[^;'"]*?\bfrom)?\s*["']([^"'\n]+)["']|\b(?:require|import)\(\s*["']([^"'\n]+)["']\s*\)/gm;

/** Returns the modules that a test file's text reaches on the disk or in a process, one entry per import. */
export function diskUse(text: string): string[] {
  const found: string[] = [];
  for (const match of codeOnly(text).matchAll(diskImport)) {
    const specifier = match[1] ?? match[2] ?? "";
    if (isDiskModule(specifier) || isWriteTestRepo(specifier)) {
      found.push(specifier);
    }
  }
  return found;
}

/** Returns true for a unit test: a `.test.ts` file that is not end-to-end. */
export function isUnitTestPath(path: string): boolean {
  if (!path.endsWith(".test.ts") || path.endsWith(".e2e.test.ts")) {
    return false;
  }
  return !path.split("/").includes("e2e");
}

/**
 * Blanks the string literal that opens a line (with a `;` after it), so an import line inside a string
 * is not code while code after the literal on the same line is still scanned. A line that opens a
 * string it does not close is blanked whole. A template literal left open on a line blanks the lines after
 * it until the line with its closing backtick; code after that backtick (and an optional `;`) is kept.
 */
function codeOnly(text: string): string {
  let state: EndState = { inTemplate: false, inComment: false };
  const kept = text.split("\n").map((line) => {
    if (state.inComment) {
      // Inside a block comment opened on an earlier line: text up to the closing `*/` is not code.
      const close = line.indexOf("*/");
      if (close < 0) {
        return " ".repeat(line.length);
      }
      const restStart = close + 2;
      const tail = line.slice(restStart);
      state = endState(tail);
      return " ".repeat(restStart) + tail;
    }
    if (state.inTemplate) {
      // Inside a template literal opened on an earlier line: text up to the closing backtick is not code.
      const close = firstBacktick(line);
      if (close < 0) {
        return " ".repeat(line.length);
      }
      const restStart = close + 1 + (line[close + 1] === ";" ? 1 : 0);
      const tail = line.slice(restStart);
      state = endState(tail);
      return " ".repeat(restStart) + tail;
    }
    if (!/^\s*["'`]/.test(line)) {
      state = endState(line);
      return line;
    }
    const literal = /^\s*(["'`])(?:\\.|(?!\1)[^\\])*\1;?/.exec(line);
    if (literal) {
      state = endState(line.slice(literal[0].length));
      return " ".repeat(literal[0].length) + line.slice(literal[0].length);
    }
    /**
     * A line led by a quote with no closing quote is blanked whole and opens nothing. A line led by a
     * backtick with no closing backtick opens a template literal: none of it is code.
     */
    state = { inTemplate: line.trimStart().startsWith("`"), inComment: false };
    return " ".repeat(line.length);
  });
  return kept.join("\n");
}

/** Index of the first backtick not escaped by a backslash, or -1. */
function firstBacktick(line: string): number {
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "\\") {
      i++;
    } else if (line[i] === "`") {
      return i;
    }
  }
  return -1;
}

/** Whether a line ends inside a template literal or a block comment that it opened. */
interface EndState {
  inTemplate: boolean;
  inComment: boolean;
}

/**
 * The state a line that starts outside a template literal and outside a block comment ends in. Inside a
 * template, quotes are plain text and only an unescaped backtick closes it; outside, a backtick opens one,
 * quotes hide backticks, and a block comment hides everything up to its `*\/`, even a backtick.
 */
function endState(line: string): EndState {
  let inTemplate = false;
  let quote = "";
  // The last code character outside strings and templates, used to tell a regex literal from a division.
  let previous = "";
  // The identifier word that ends at `previous`, or "" when the last code character is not a letter.
  let word = "";
  for (let i = 0; i < line.length; i++) {
    const c = line.charAt(i);
    const isComment = !inTemplate && !quote && isCommentStart(line, { index: i });
    if (isComment) {
      if (line.charAt(i + 1) === "/") {
        // A line comment: the rest of the line is not code.
        break;
      }
      const close = line.indexOf("*/", i + 2);
      if (close < 0) {
        return { inTemplate: false, inComment: true };
      }
      // A closed block comment is skipped like a space.
      i = close + 1;
      continue;
    }
    if (inTemplate) {
      if (c === "\\") {
        i++;
      } else if (c === "`") {
        inTemplate = false;
        previous = "`";
        word = "";
      }
    } else if (quote) {
      if (c === "\\") {
        i++;
      } else if (c === quote) {
        quote = "";
        previous = '"';
        word = "";
      }
    } else if (c === "\\") {
      i++;
      previous = "a";
      word = "";
    } else if (c === "/" && regexMayStart(previous, word)) {
      i = regexEnd(line, { from: i + 1 });
      previous = ")";
      word = "";
    } else if (c === '"' || c === "'") {
      quote = c;
      previous = '"';
      word = "";
    } else if (c === "`") {
      inTemplate = true;
    } else if (c.trim() !== "") {
      previous = c;
      word = /[\w$]/.test(c) ? word + c : "";
    }
  }
  return { inTemplate, inComment: false };
}

interface IsCommentStartOptions {
  index: number;
}

/** True when a slash at `options.index` starts a `//` or `/*` comment. */
function isCommentStart(line: string, options: IsCommentStartOptions): boolean {
  const next = line.charAt(options.index + 1);
  return line.charAt(options.index) === "/" && (next === "/" || next === "*");
}

/** Keywords after which an expression starts, so a slash after one starts a regex literal. */
const keywordsBeforeExpression = new Set([
  "return",
  "typeof",
  "case",
  "do",
  "else",
  "in",
  "of",
  "void",
  "yield",
  "await",
  "delete",
]);

/** True when a slash after this code character starts a regex literal, not a division. */
function regexMayStart(previous: string, word: string): boolean {
  return (
    previous === "" ||
    "(,=:[!&|?{};+-*%<>~^".includes(previous) ||
    keywordsBeforeExpression.has(word)
  );
}

interface RegexEndOptions {
  from: number;
}

/**
 * Index of the slash that closes a regex literal whose body starts at `options.from`. Returns the line
 * length when the literal is not closed on the line, which ends the scan.
 */
function regexEnd(line: string, options: RegexEndOptions): number {
  for (let i = options.from; i < line.length; i++) {
    if (line.charAt(i) === "\\") {
      i++;
    } else if (line.charAt(i) === "/") {
      return i;
    }
  }
  return line.length;
}

function isDiskModule(specifier: string): boolean {
  return diskModules.has(specifier.replace(/^node:/, ""));
}

function isWriteTestRepo(specifier: string): boolean {
  return specifier === "@zambil/core/write-test-repo" || /write-test-repo(\.ts)?$/.test(specifier);
}
