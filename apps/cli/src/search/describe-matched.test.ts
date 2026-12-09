import { describe, expect, test } from "vite-plus/test";
import { describeMatched } from "./describe-matched.ts";

describe("describeMatched", () => {
  test("names a description or a name by its kind alone", () => {
    expect([
      describeMatched({ kind: "description", text: "How to rebase." }),
      describeMatched({ kind: "name", text: "rebase" }),
    ]).toEqual(["description", "name"]);
  });

  test("gives a trigger or an alias with its text in quotes", () => {
    expect([
      describeMatched({ kind: "trigger", text: "deploy it" }),
      describeMatched({ kind: "alias", text: "for loops" }),
    ]).toEqual(['trigger "deploy it"', 'alias "for loops"']);
  });
});
