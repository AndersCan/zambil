/**
 * An `import` or `export ... from` statement, or an `import(...)` call, with its quoted specifier.
 * The clause before `from` may span lines only at one `{...}` group or before it, and `from` may start a later line.
 * Otherwise the clause stops at a newline, so a line start with no `from` fails fast instead of scanning to end of file.
 */
const specifierPattern =
  /(?:(?:^|[;}\n])[^\S\n]*(?:import\s*|(?:import|export)\b[^;"'\n{}]*(?:\n[^\S\n]*)?(?:\{[^;"'{}]*\}[^;"'\n{}]*)?(?:\n\s*)?\bfrom\s*)|(?<![.$\w])import\s*\(\s*)(["'])(?<specifier>[^"'\n]+)\1/g;

/**
 * True when the JavaScript source imports, re-exports or dynamically imports a bare package name
 * such as `react`. Relative and absolute specifiers do not count, nor does code inside a string.
 */
export function importsBarePackage(source: string): boolean {
  for (const match of source.matchAll(specifierPattern)) {
    if (!/^[./]/.test(match.groups?.specifier ?? ".")) return true;
  }
  return false;
}
