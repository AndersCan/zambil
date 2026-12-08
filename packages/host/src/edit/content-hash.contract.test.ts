import { describe, expect, test } from "vite-plus/test";
import { contentHash } from "./content-hash.ts";

describe("contentHash", () => {
  test("the empty text gives the SHA-256 of no bytes", () => {
    expect(contentHash("")).toStrictEqual(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
  });

  test("abc gives its SHA-256", () => {
    expect(contentHash("abc")).toStrictEqual(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  test("the result is 64 lowercase hex characters", () => {
    expect(contentHash("abc")).toMatch(/^[0-9a-f]{64}$/);
    expect(contentHash("")).toMatch(/^[0-9a-f]{64}$/);
  });

  test("the same text gives the same hash", () => {
    expect(contentHash("abc")).toStrictEqual(contentHash("abc"));
  });

  test("a different text gives a different hash", () => {
    expect(contentHash("abc")).not.toStrictEqual(contentHash("abd"));
    expect(contentHash("abc")).not.toStrictEqual(contentHash("abc\n"));
    expect(contentHash("abc")).not.toStrictEqual(contentHash("ABC"));
  });

  test("the text is hashed as UTF-8, so a precomposed and a decomposed accent differ", () => {
    const precomposed = contentHash("é");
    expect(precomposed).toMatch(/^[0-9a-f]{64}$/);
    expect(precomposed).not.toStrictEqual(contentHash("é"));
  });
});
