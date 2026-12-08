/**
 * The start of a shell command that runs `zambil hook`: the program, by any path and quoting, after
 * any `NAME=value` settings, at the start of a command line or after a shell operator. Text that
 * only mentions `zambil hook` inside another command does not match.
 */
export const zambilCommandPattern =
  /(?:^|[;&|({]\s*)(?:[A-Za-z_]\w*=(?:'[^']*'|"[^"]*"|\S)*\s+)*(?:'[^']*\/|"[^"]*\/|[^\s'"]*\/)?['"]?zambil['"]?\s+hook(?:\s|$)/;
