/**
 * The start of a shell command that runs `zambil hook`: the program, by any path and quoting, after
 * any `NAME=value` settings, at the start of the command line or after a shell operator outside
 * quotes. The scan steps over single- and double-quoted text as a unit, so a `;` or `&&` inside
 * quotes is not a boundary. Text that only mentions `zambil hook` inside another command does not
 * match.
 */
export const zambilCommandPattern =
  /^(?:(?:\\.|'[^']*'|"(?:[^"\\]|\\.)*"|[^'"\\])*?[;&|({]\s*)?(?:[A-Za-z_]\w*=(?:'[^']*'|"[^"]*"|\S)*\s+)*(?:'[^']*\/|"[^"]*\/|[^\s'"]*\/)?['"]?zambil['"]?\s+hook(?:\s|$)/;
