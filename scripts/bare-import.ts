/**
 * True when the JavaScript source imports, re-exports or dynamically imports a bare package name
 * such as `react`. Relative and absolute specifiers do not count.
 */
export function importsBarePackage(source: string): boolean {
  for (const match of source.matchAll(
    /(?<![.$\w])(?:from\s*|import\s*\(?\s*)(["'])([^"'\n]+)\1/g,
  )) {
    if (!/^[./]/.test(match[2] ?? ".")) return true;
  }
  return false;
}
