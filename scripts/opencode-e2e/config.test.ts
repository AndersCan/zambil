import { describe, expect, test } from "vite-plus/test";
import { opencodeBinFrom } from "./config.ts";

describe("opencodeBinFrom", () => {
  test("uses OPENCODE_BIN when it is set", () => {
    expect(opencodeBinFrom({ OPENCODE_BIN: "/opt/oc/bin/opencode" })).toBe("/opt/oc/bin/opencode");
  });

  test("falls back to opencode on PATH when OPENCODE_BIN is unset", () => {
    expect(opencodeBinFrom({})).toBe("opencode");
  });
});
