import { describe, expect, test } from "vite-plus/test";
import { left, right } from "@zambil/core/either";
import { formFakes } from "./form-fakes.ts";
import type { Note } from "@zambil/core/note";

const note: Note = {
  kind: "note",
  name: "a",
  path: "a.md",
  aliases: [],
  tags: [],
  hooks: [],
  projects: [],
  paths: [],
  triggers: [],
  expiry: { kind: "never" },
  properties: {},
};

describe("formFakes", () => {
  test("record each call and give the fixed answers", async () => {
    const fakes = formFakes({ create: right({ path: "b.md" }), rename: left({ kind: "stale" }) });
    const request = { folder: "", name: "b", description: "", body: "x", hooks: [] };
    const created = await fakes.create(request);
    const renamed = await fakes.rename(note, { newName: "c", expectedHash: "h" });
    expect({ created, renamed, creates: fakes.creates, renames: fakes.renames }).toStrictEqual({
      created: right({ path: "b.md" }),
      renamed: left({ kind: "stale" }),
      creates: [request],
      renames: [{ note, options: { newName: "c", expectedHash: "h" } }],
    });
  });

  test("refuse by default, saying the test did not expect the call", async () => {
    const fakes = formFakes();
    const created = await fakes.create({
      folder: "",
      name: "b",
      description: "",
      body: "",
      hooks: [],
    });
    const renamed = await fakes.rename(note, { newName: "c", expectedHash: "h" });
    expect({ created, renamed }).toStrictEqual({
      created: left("create is not part of this test"),
      renamed: left({ kind: "refused", message: "rename is not part of this test" }),
    });
  });
});
