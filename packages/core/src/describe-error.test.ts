import { describeError } from "./describe-error.ts";
import { describe, expect, test } from "vite-plus/test";

describe("describeError", () => {
  test("gives the message of an error", () => {
    expect(describeError(new Error("disk full"))).toBe("disk full");
  });

  test("gives the text of a string", () => {
    expect(describeError("text")).toBe("text");
  });

  test("gives a text for a value that String cannot convert", () => {
    expect(describeError(Object.create(null))).toBe("[object Object]");
  });
});
