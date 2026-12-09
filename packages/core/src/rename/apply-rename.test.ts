import { applyRename, type RenameFiles, type RenamePlan } from "./apply-rename.ts";
import { describe, expect, test } from "vite-plus/test";
import { left } from "../either.ts";
import { memoryRenameFiles } from "./memory-rename-files.ts";

const DRAFT = "notes/draft-plan.md";
const PLAN = "notes/plan.md";
const ROADMAP = "notes/roadmap.md";
const INDEX = "notes/index.md";

const initial = {
  [DRAFT]: "# Draft\n",
  [ROADMAP]: "Next: [[draft-plan]].\n",
  [INDEX]: "- [[draft-plan]]\n",
};

const plan: RenamePlan = {
  from: DRAFT,
  to: PLAN,
  text: "# Plan\n",
  rewrites: [
    { path: ROADMAP, before: "Next: [[draft-plan]].\n", after: "Next: [[plan]].\n" },
    { path: INDEX, before: "- [[draft-plan]]\n", after: "- [[plan]]\n" },
  ],
};

describe("applyRename edges and failures", () => {
  test("a failed remove with no rewrites deletes only the new note", () => {
    const memory = memoryRenameFiles(initial, { failing: [`remove ${DRAFT}`] });
    expect(applyRename({ ...plan, rewrites: [] }, { files: memory.files })).toStrictEqual({
      ok: false,
      error: `zambil cannot remove ${DRAFT}: remove failed. Nothing was changed.`,
    });
    expect(memory.calls).toStrictEqual([`create ${PLAN}`, `remove ${DRAFT}`, `remove ${PLAN}`]);
    expect(Object.fromEntries(memory.contents)).toStrictEqual(initial);
  });

  test("a failed first replace is undone by writing its own before text back, then the new note is removed", () => {
    const memory = memoryRenameFiles(initial);
    let refused = false;
    const files: RenameFiles = {
      ...memory.files,
      replace: (file) => {
        if (file.path === ROADMAP && !refused) {
          refused = true;
          return left("replace failed");
        }
        return memory.files.replace(file);
      },
    };
    expect(applyRename(plan, { files })).toStrictEqual({
      ok: false,
      error: `zambil cannot write ${ROADMAP}: replace failed. Nothing was changed.`,
    });
    expect(memory.calls).toStrictEqual([`create ${PLAN}`, `replace ${ROADMAP}`, `remove ${PLAN}`]);
    expect(Object.fromEntries(memory.contents)).toStrictEqual(initial);
  });
});
