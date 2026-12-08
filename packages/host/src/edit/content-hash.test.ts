import { describe, expect, test } from "vite-plus/test";
import { contentHash } from "./content-hash.ts";

describe("contentHash", () => {
  test("a longer text gives its own 64-character lowercase hex SHA-256", () => {
    expect(contentHash("hello world")).toStrictEqual(
      "b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9",
    );
  });

  test("repeated calls on the same text give the same hash", () => {
    expect(contentHash("line one\nline two\n")).toStrictEqual(contentHash("line one\nline two\n"));
  });

  test("a single added newline changes the hash", () => {
    expect(contentHash("a\nb")).not.toStrictEqual(contentHash("a\nb\n"));
  });

  test("texts that differ only in line endings hash differently", () => {
    expect(contentHash("a\r\nb")).not.toStrictEqual(contentHash("a\nb"));
  });
});
