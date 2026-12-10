/** An `import` or `export ... from` statement, or an `import(...)` call, with its quoted specifier. */
const specifierPattern =
  /(?:(?:^|[;}\n])\s*(?:import\s*|(?:import|export)\b[^;"'\n]*?\bfrom\s*)|(?<![.$\w])import\s*\(\s*)(["'])(?<specifier>[^"'\n]+)\1/g;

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
