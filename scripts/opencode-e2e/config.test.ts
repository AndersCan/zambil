import { describe, expect, test } from "vite-plus/test";
import { isProofRequired } from "./config.ts";

describe("isProofRequired", () => {
  test("is true only when CI is the string true", () => {
    expect(isProofRequired({ CI: "true" })).toEqual(true);
  });

  test("is false when CI is set to anything else", () => {
    expect(isProofRequired({ CI: "false" })).toEqual(false);
    expect(isProofRequired({ CI: "1" })).toEqual(false);
  });

  test("is false when CI is unset", () => {
    expect(isProofRequired({})).toEqual(false);
  });

  test("is false in CI when OPENCODE_PROOF is skip", () => {
    expect(isProofRequired({ CI: "true", OPENCODE_PROOF: "skip" })).toEqual(false);
  });
});
