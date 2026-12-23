/**
 * Matches a shell command line that runs `zambil hook`: the program by any path, quoting or
 * backslashes, after `NAME=value` settings, first or after a newline or an operator outside quotes.
 * Quoted text is one unit; a `$(` inside double quotes starts commands that end at its `)`.
 */
export const zambilCommandPattern =
  /^(?:(?:\\\n)+|(?:\\[\s\S]|'[^']*'|"(?:[^"\\]|\\[\s\S])*"|[^'"\\])*?[\n;&|({](?:\s|\\\n)*|(?:\\[\s\S]|'[^']*'|"(?:[^"\\]|\\[\s\S])*"|[^'"\\])*?"(?:[^"\\$]|\\[\s\S]|\$(?!\())*\$\((?:(?:[^()'"\\]|\\[\s\S]|'[^']*'|"[^"]*"|\([^()]*\))*?[\n;&|](?:\s|\\\n)*)?)?(?:[A-Za-z_]\w*=(?:'[^']*'|"[^"]*"|\S)*\s+)*(?:'(?:[^']|'\\'')*\/|"[^"]*\/|[^\s'"]*\/)?['"]?\\?z\\?a\\?m\\?b\\?i\\?l['"]?\s+hook(?:[\s)"';&|]|$)/;
