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

  test("gives a text for an error whose message is not a string", () => {
    const error = new Error("unused");
    Object.defineProperty(error, "message", { value: Symbol("odd") });
    expect(describeError(error)).toBe("Symbol(odd)");
  });

  test("gives the text of an error whose message is a symbol", () => {
    const error = new Error("unused");
    Object.defineProperty(error, "message", { value: Symbol("s") });
    expect(describeError(error)).toBe("Symbol(s)");
  });

  test("gives the error type for an error whose message has no string form", () => {
    const error = new Error("unused");
    Object.defineProperty(error, "message", { value: Object.create(null) });
    expect(describeError(error)).toBe("[object Error]");
  });

  test("gives a text for an error whose message cannot become a string", () => {
    const error = new Error("unused");
    Object.defineProperty(error, "message", {
      value: {
        toString: () => {
          throw new Error("no text");
        },
      },
    });
    expect(describeError(error)).toBe("[object Error]");
  });

  test("gives a text for a revoked proxy, which throws on any access", () => {
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();
    expect(describeError(proxy)).toBe("unknown error");
  });
});
