import { describe, expect, test } from "vite-plus/test";
import { zambilCommandPattern } from "./zambil-command-pattern.ts";

describe("zambilCommandPattern", () => {
  test.each([
    ["a backslash-newline before the ;", "echo a \\\n; zambil hook x"],
    ["a backslash-newline inside double quotes", 'echo "a \\\n b"; zambil hook x'],
    ["a newline between the commands", "echo first\n/usr/bin/zambil hook --repo /r"],
    ["a $( ) inside double quotes", 'echo "$(zambil hook prompt)"'],
    ["a ; inside a $( ) in double quotes", 'echo "$(date; zambil hook prompt)"'],
    ["a backslash before the program", "\\zambil hook"],
    ["a backslash before the program after a ;", "echo x; \\zambil hook"],
    ["a backslash inside the program name", "z\\ambil hook"],
    ["a $ before a $( inside double quotes", 'echo "$5 $(date; zambil hook x)"'],
    ["a $( ) closed right after the hook", 'echo "$(zambil hook)"'],
    ["a $( ) closed right after the hook, then a ;", 'echo "$(zambil hook)"; x'],
    ["a program path with a quote escape", "'/home/o'\\''brien/bin/zambil' hook --repo /r"],
    ["a quote escape after a ;", "echo x; '/home/o'\\''brien/zambil' hook"],
  ])("finds the zambil hook after %s", (_case, command) => {
    expect(zambilCommandPattern.test(command)).toBe(true);
  });

  test.each([
    ["a backslash-newline that joins the program to echo", "echo a \\\nzambil hook x"],
    ["a ; inside double quotes", 'echo "a; zambil hook x"'],
    ["an escaped quote inside double quotes", 'echo "a \\" b; zambil hook x"'],
    ["a ; inside single quotes", "echo 'a; zambil hook x'"],
    ["a $ that starts no substitution", 'echo "cost $5; zambil hook x"'],
    ["quoted text with a quote escape", "echo '/home/o'\\''brien/bin/zambil hook'"],
  ])("finds no zambil hook in %s", (_case, command) => {
    expect(zambilCommandPattern.test(command)).toBe(false);
  });
});
