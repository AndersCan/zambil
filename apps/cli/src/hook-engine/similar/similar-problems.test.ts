import { expect, test } from "vite-plus/test";
import { similarProblem, skippedProblem } from "./similar-problems.ts";
import { countSearchTexts } from "../../index/count-search-texts.ts";

test("a missing model names the index command", () => {
  const error = { kind: "no-model" as const, message: "the model is not downloaded" };
  expect(similarProblem(error, { indexCommand: "zambil index" })).toBe(
    "no similar notes, because the model is not downloaded. Run `zambil index`.",
  );
});

test("a failed match has no index command", () => {
  const error = { kind: "failed" as const, message: "the search threw" };
  expect(similarProblem(error, { indexCommand: "zambil index" })).toBe(
    "no similar notes, because the search threw.",
  );
});

test('one skipped search text uses "is"', () => {
  expect(skippedProblem(1, { indexCommand: "zambil index" })).toBe(
    `${countSearchTexts(1)} is not in the index, so the similarity match did not score them. Run \`zambil index\`.`,
  );
});

test('two skipped search texts use "are"', () => {
  expect(skippedProblem(2, { indexCommand: "zambil index" })).toBe(
    `${countSearchTexts(2)} are not in the index, so the similarity match did not score them. Run \`zambil index\`.`,
  );
});
