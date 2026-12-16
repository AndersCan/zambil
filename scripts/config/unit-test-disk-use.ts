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
 * string it does not close is blanked whole, except that a line led by a backtick with no closing backtick
 * on it blanks only that backtick and an optional `;`, keeping the rest of the line as code.
 */
function codeOnly(text: string): string {
  const lines = text.split("\n");
  const kept = lines.map((line) => {
    if (!/^\s*["'`]/.test(line)) {
      return line;
    }
    const literal = /^\s*(["'`])(?:\\.|(?!\1)[^\\])*\1;?/.exec(line);
    if (literal) {
      return " ".repeat(literal[0].length) + line.slice(literal[0].length);
    }
    const tick = /^\s*`;?/.exec(line);
    if (tick) {
      return " ".repeat(tick[0].length) + line.slice(tick[0].length);
    }
    return " ".repeat(line.length);
  });
  return kept.join("\n");
}

function isDiskModule(specifier: string): boolean {
  return diskModules.has(specifier.replace(/^node:/, ""));
}

function isWriteTestRepo(specifier: string): boolean {
  return specifier === "@zambil/core/write-test-repo" || /write-test-repo(\.ts)?$/.test(specifier);
}
