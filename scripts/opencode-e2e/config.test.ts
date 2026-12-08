import { describe, expect, test } from "vite-plus/test";
import { isCi } from "./config.ts";

describe("isCi", () => {
  test("is true only when CI is the string true", () => {
    expect(isCi({ CI: "true" })).toEqual(true);
  });

  test("is false when CI is set to anything else", () => {
    expect(isCi({ CI: "false" })).toEqual(false);
    expect(isCi({ CI: "1" })).toEqual(false);
  });

  test("is false when CI is unset", () => {
    expect(isCi({})).toEqual(false);
  });
});
