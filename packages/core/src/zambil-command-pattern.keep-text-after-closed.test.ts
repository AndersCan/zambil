import { describe, expect, test } from "vite-plus/test";
import { zambilCommandPattern } from "./zambil-command-pattern.ts";

describe("zambilCommandPattern with text after a closed $( ) in double quotes", () => {
  test.each([
    ["a ; after the $( ) closes", 'echo "x $(cat f) ; zambil hook"'],
    ["a && after the $( ) closes", 'echo "x $(cat f) && zambil hook"'],
    ["a | after the $( ) closes", 'echo "$(date) | zambil hook"'],
    ["a ; after a $( ) that closes before the hook", 'echo "$5 $(date); zambil hook x"'],
  ])("finds no zambil hook in %s", (_case, command) => {
    expect(zambilCommandPattern.test(command)).toBe(false);
  });

  test("still finds a hook inside an open $( )", () => {
    expect(zambilCommandPattern.test('echo "$(date; zambil hook prompt)"')).toBe(true);
  });
});
