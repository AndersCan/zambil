import { applyRename, type RenamePlan } from "./apply-rename.ts";
import { describe, expect, test } from "vite-plus/test";
import { memoryRenameFiles } from "./memory-rename-files.ts";

const DRAFT = "notes/draft-plan.md";
const PLAN = "notes/plan.md";
const ROADMAP = "notes/roadmap.md";
const INDEX = "notes/index.md";
const TODO = "notes/todo.md";

const initial = {
  [DRAFT]: "# Draft\n",
  [ROADMAP]: "Next: [[draft-plan]].\n",
  [INDEX]: "- [[draft-plan]]\n",
  [TODO]: "- [ ] read [[draft-plan]]\n",
};

// Rewrites are listed in plan order, which is not path order.
const plan: RenamePlan = {
  from: DRAFT,
  to: PLAN,
  text: "# Plan\n",
  rewrites: [
    { path: ROADMAP, before: "Next: [[draft-plan]].\n", after: "Next: [[plan]].\n" },
    { path: INDEX, before: "- [[draft-plan]]\n", after: "- [[plan]]\n" },
    { path: TODO, before: "- [ ] read [[draft-plan]]\n", after: "- [ ] read [[plan]]\n" },
  ],
};

describe("applyRename", () => {
  test("creates the new note, writes each rewrite in plan order, removes the old note, and gives right(undefined)", () => {
    const memory = memoryRenameFiles(initial);
    expect(applyRename(plan, { files: memory.files })).toStrictEqual({
      ok: true,
      value: undefined,
    });
    expect(memory.calls).toStrictEqual([
      `create ${PLAN}`,
      `replace ${ROADMAP}`,
      `replace ${INDEX}`,
      `replace ${TODO}`,
      `remove ${DRAFT}`,
    ]);
    expect(Object.fromEntries(memory.contents)).toStrictEqual({
      [PLAN]: "# Plan\n",
      [ROADMAP]: "Next: [[plan]].\n",
      [INDEX]: "- [[plan]]\n",
      [TODO]: "- [ ] read [[plan]]\n",
    });
  });

  test("a plan with no rewrites only creates the new note and removes the old one", () => {
    const memory = memoryRenameFiles(initial);
    expect(applyRename({ ...plan, rewrites: [] }, { files: memory.files })).toStrictEqual({
      ok: true,
      value: undefined,
    });
    expect(memory.calls).toStrictEqual([`create ${PLAN}`, `remove ${DRAFT}`]);
    expect(Object.fromEntries(memory.contents)).toStrictEqual({
      [PLAN]: "# Plan\n",
      [ROADMAP]: "Next: [[draft-plan]].\n",
      [INDEX]: "- [[draft-plan]]\n",
      [TODO]: "- [ ] read [[draft-plan]]\n",
    });
  });

  test("a failed create stops at once, undoes nothing, and says nothing was changed", () => {
    const memory = memoryRenameFiles(initial, { failing: [`create ${PLAN}`] });
    expect(applyRename(plan, { files: memory.files })).toStrictEqual({
      ok: false,
      error: `zambil cannot write ${PLAN}: create failed. Nothing was changed.`,
    });
    expect(memory.calls).toStrictEqual([`create ${PLAN}`]);
    expect(Object.fromEntries(memory.contents)).toStrictEqual(initial);
  });

  test("a failed replace stops the writes at that call: later rewrites and the remove are not attempted", () => {
    const memory = memoryRenameFiles(initial, { failing: [`replace ${ROADMAP}`] });
    expect(applyRename(plan, { files: memory.files })).toStrictEqual({
      ok: false,
      error: `zambil cannot write ${ROADMAP}: replace failed. These files could not be put back: ${ROADMAP} (replace failed).`,
    });
    expect(memory.calls).toStrictEqual([
      `create ${PLAN}`,
      `replace ${ROADMAP}`,
      `replace ${ROADMAP}`,
      `remove ${PLAN}`,
    ]);
  });

  test("a failed replace is put back first, then the rewrites already written latest first, then the new note is removed", () => {
    const memory = memoryRenameFiles(initial, { failing: [`replace ${TODO}`] });
    expect(applyRename(plan, { files: memory.files })).toStrictEqual({
      ok: false,
      error: `zambil cannot write ${TODO}: replace failed. These files could not be put back: ${TODO} (replace failed).`,
    });
    expect(memory.calls).toStrictEqual([
      `create ${PLAN}`,
      `replace ${ROADMAP}`,
      `replace ${INDEX}`,
      `replace ${TODO}`,
      `replace ${TODO}`,
      `replace ${INDEX}`,
      `replace ${ROADMAP}`,
      `remove ${PLAN}`,
    ]);
    expect(Object.fromEntries(memory.contents)).toStrictEqual({
      [DRAFT]: "# Draft\n",
      [ROADMAP]: "Next: [[draft-plan]].\n",
      [INDEX]: "- [[draft-plan]]\n",
      [TODO]: "- [ ] read [[draft-plan]]\n",
    });
  });

  test("a failed remove of the old note is undone latest rewrite first, and says nothing was changed", () => {
    const memory = memoryRenameFiles(initial, { failing: [`remove ${DRAFT}`] });
    expect(applyRename(plan, { files: memory.files })).toStrictEqual({
      ok: false,
      error: `zambil cannot remove ${DRAFT}: remove failed. Nothing was changed.`,
    });
    expect(memory.calls).toStrictEqual([
      `create ${PLAN}`,
      `replace ${ROADMAP}`,
      `replace ${INDEX}`,
      `replace ${TODO}`,
      `remove ${DRAFT}`,
      `replace ${TODO}`,
      `replace ${INDEX}`,
      `replace ${ROADMAP}`,
      `remove ${PLAN}`,
    ]);
    expect(Object.fromEntries(memory.contents)).toStrictEqual(initial);
  });

  test("undo calls that fail are listed in the order made, and do not stop the other undo calls", () => {
    const memory = memoryRenameFiles(initial, {
      failing: [`remove ${DRAFT}`, `replace ${ROADMAP} #2`, `remove ${PLAN}`],
    });
    expect(applyRename(plan, { files: memory.files })).toStrictEqual({
      ok: false,
      error: `zambil cannot remove ${DRAFT}: remove failed. These files could not be put back: ${ROADMAP} (replace failed), ${PLAN} (remove failed).`,
    });
    expect(memory.calls).toStrictEqual([
      `create ${PLAN}`,
      `replace ${ROADMAP}`,
      `replace ${INDEX}`,
      `replace ${TODO}`,
      `remove ${DRAFT}`,
      `replace ${TODO}`,
      `replace ${INDEX}`,
      `replace ${ROADMAP}`,
      `remove ${PLAN}`,
    ]);
    expect(Object.fromEntries(memory.contents)).toStrictEqual({
      [DRAFT]: "# Draft\n",
      [PLAN]: "# Plan\n",
      [ROADMAP]: "Next: [[plan]].\n",
      [INDEX]: "- [[draft-plan]]\n",
      [TODO]: "- [ ] read [[draft-plan]]\n",
    });
  });
});
