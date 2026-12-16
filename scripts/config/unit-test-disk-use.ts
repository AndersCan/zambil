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
 * string it does not close is blanked whole. A template literal left open across lines blanks the
 * lines inside it, and a line led by a backtick closes it, keeping the rest of that line as code.
 */
function codeOnly(text: string): string {
  const lines = text.split("\n");
  let inTemplate = false;
  const kept = lines.map((line) => {
    if (inTemplate) {
      const close = /(?<!\\)`;?/.exec(line);
      if (!close) {
        return " ".repeat(line.length);
      }
      const cut = close.index + close[0].length;
      inTemplate = opensTemplate(line.slice(cut));
      return " ".repeat(cut) + line.slice(cut);
    }
    const literal = /^\s*(["'`])(?:\\.|(?!\1)[^\\])*\1;?/.exec(line);
    inTemplate = opensTemplate(literal ? line.slice(literal[0].length) : line);
    if (literal) {
      return " ".repeat(literal[0].length) + line.slice(literal[0].length);
    }
    return /^\s*["'`]/.test(line) ? " ".repeat(line.length) : line;
  });
  return kept.join("\n");
}

/** True when a line leaves a template literal open: an odd count of unescaped backticks. */
function opensTemplate(line: string): boolean {
  return (line.replace(/\\./g, "").split("`").length - 1) % 2 === 1;
}

function isDiskModule(specifier: string): boolean {
  return diskModules.has(specifier.replace(/^node:/, ""));
}

function isWriteTestRepo(specifier: string): boolean {
  return specifier === "@zambil/core/write-test-repo" || /write-test-repo(\.ts)?$/.test(specifier);
}
