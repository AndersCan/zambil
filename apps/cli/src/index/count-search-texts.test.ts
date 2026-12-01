import { describe, expect, test } from "vite-plus/test";
import { countSearchTexts } from "./count-search-texts.ts";

describe("countSearchTexts", () => {
  test("says one text in the singular and any other count in the plural", () => {
    expect([1, 2, 111].map(countSearchTexts)).toEqual([
      "1 description, trigger or name",
      "2 descriptions, triggers and names",
      "111 descriptions, triggers and names",
    ]);
  });
});
