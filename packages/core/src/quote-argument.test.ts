import { quoteArgument } from "./quote-argument.ts";
import { describe, expect, test } from "vite-plus/test";

describe("quoteArgument", () => {
  test("quotes a leading tilde so the shell does not expand it to a home directory", () => {
    expect(quoteArgument("~")).toBe("'~'");
    expect(quoteArgument("~root")).toBe("'~root'");
    expect(quoteArgument("~/notes")).toBe("'~/notes'");
  });

  test("leaves plain names and interior tildes unquoted", () => {
    expect(quoteArgument("notes")).toBe("notes");
    expect(quoteArgument("a~b")).toBe("a~b");
  });
});
