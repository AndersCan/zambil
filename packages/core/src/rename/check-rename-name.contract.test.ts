import { describe, expect, test } from "vite-plus/test";
import { checkNewName } from "../write/check-new-name.ts";
import { checkRenameName } from "./check-rename-name.ts";
import type { ConfigurationRepo } from "../repo/configuration-repo.ts";
import { loadRepo } from "../repo/load-repo.ts";
import type { Note } from "../note/note.ts";
import { writeTestRepo } from "../repo/write-test-repo.ts";

async function loadNamed(files: Record<string, string>): Promise<ConfigurationRepo> {
  const loaded = loadRepo(await writeTestRepo(files));
  if (!loaded.ok) throw new Error(loaded.error.message);
  return loaded.value;
}

interface NoteAtOptions {
  path: string;
}

function noteAt(repo: ConfigurationRepo, options: NoteAtOptions): Note {
  const note = repo.notes.find((candidate) => candidate.path === options.path);
  if (note === undefined) throw new Error(`no note at ${options.path}`);
  return note;
}

describe("checkRenameName", () => {
  describe("the rename gives the note's path with the new name", () => {
    test("a note at the root keeps its folder and gets the new name", async () => {
      const repo = await loadNamed({ "old.md": "Old." });
      const result = checkRenameName(noteAt(repo, { path: "old.md" }), { repo, newName: "fresh" });
      expect(result).toStrictEqual({ ok: true, value: "fresh.md" });
    });

    test("a note in a folder keeps the same folder", async () => {
      const repo = await loadNamed({ "notes/plans/old.md": "Old." });
      const result = checkRenameName(noteAt(repo, { path: "notes/plans/old.md" }), {
        repo,
        newName: "fresh-plan",
      });
      expect(result).toStrictEqual({ ok: true, value: "notes/plans/fresh-plan.md" });
    });
  });

  describe("rule 1: a skill takes the name of its folder", () => {
    test("a skill is refused and told to rename its folder", async () => {
      const repo = await loadNamed({ "skills/release/SKILL.md": "Ship it." });
      const result = checkRenameName(noteAt(repo, { path: "skills/release/SKILL.md" }), {
        repo,
        newName: "shipping",
      });
      expect(result).toStrictEqual({
        ok: false,
        error:
          "skills/release/SKILL.md is a skill, and a skill takes the name of its folder. Rename the folder instead.",
      });
    });

    test("the skill check runs before the name check", async () => {
      const repo = await loadNamed({
        "skills/release/SKILL.md": "Ship it.",
        "notes/release.md": "Notes.",
      });
      const result = checkRenameName(noteAt(repo, { path: "skills/release/SKILL.md" }), {
        repo,
        newName: "shipping",
      });
      expect(result).toStrictEqual({
        ok: false,
        error:
          "skills/release/SKILL.md is a skill, and a skill takes the name of its folder. Rename the folder instead.",
      });
    });
  });

  describe("rule 2: the note's name must find this note alone", () => {
    test("a name that two filenames share is refused with both paths", async () => {
      const repo = await loadNamed({
        "notes/a/topic.md": "A.",
        "notes/b/topic.md": "B.",
      });
      const result = checkRenameName(noteAt(repo, { path: "notes/a/topic.md" }), {
        repo,
        newName: "subject",
      });
      expect(result).toStrictEqual({
        ok: false,
        error:
          'The name "topic" is used by more than one note: notes/a/topic.md, notes/b/topic.md. Make the names unique first.',
      });
    });

    test("a name that a filename and an alias share is refused with both paths", async () => {
      const repo = await loadNamed({
        "notes/other.md": "---\naliases: [topic]\n---\nOther.",
        "notes/topic.md": "Topic.",
      });
      const result = checkRenameName(noteAt(repo, { path: "notes/topic.md" }), {
        repo,
        newName: "subject",
      });
      expect(result).toStrictEqual({
        ok: false,
        error:
          'The name "topic" is used by more than one note: notes/other.md, notes/topic.md. Make the names unique first.',
      });
    });

    test("a note the repo does not hold is refused with its own path alone", async () => {
      const note = noteAt(await loadNamed({ "notes/topic.md": "Topic." }), {
        path: "notes/topic.md",
      });
      const repo = await loadNamed({ "notes/other.md": "Other." });
      const result = checkRenameName(note, { repo, newName: "subject" });
      expect(result).toStrictEqual({
        ok: false,
        error:
          'The name "topic" is used by more than one note: notes/topic.md. Make the names unique first.',
      });
    });

    test("a name that another note holds is refused with this note's path alone", async () => {
      const note = noteAt(await loadNamed({ "notes/a/topic.md": "A." }), {
        path: "notes/a/topic.md",
      });
      const repo = await loadNamed({ "notes/b/topic.md": "B." });
      const result = checkRenameName(note, { repo, newName: "subject" });
      expect(result).toStrictEqual({
        ok: false,
        error:
          'The name "topic" is used by more than one note: notes/a/topic.md. Make the names unique first.',
      });
    });

    test("the name check runs before checkNewName", async () => {
      const repo = await loadNamed({
        "notes/a/topic.md": "A.",
        "notes/b/topic.md": "B.",
      });
      const result = checkRenameName(noteAt(repo, { path: "notes/a/topic.md" }), {
        repo,
        newName: "draft/topic",
      });
      expect(result).toStrictEqual({
        ok: false,
        error:
          'The name "topic" is used by more than one note: notes/a/topic.md, notes/b/topic.md. Make the names unique first.',
      });
    });
  });

  describe("rule 3: checkNewName refuses the new name", () => {
    test("a name with a character a filename cannot have is refused with checkNewName's message", async () => {
      const repo = await loadNamed({ "notes/topic.md": "Topic." });
      const result = checkRenameName(noteAt(repo, { path: "notes/topic.md" }), {
        repo,
        newName: "draft/topic",
      });
      expect(result).toStrictEqual(checkNewName("draft/topic"));
    });

    test("a name ending in .md is refused with checkNewName's message", async () => {
      const repo = await loadNamed({ "notes/topic.md": "Topic." });
      const result = checkRenameName(noteAt(repo, { path: "notes/topic.md" }), {
        repo,
        newName: "fresh.md",
      });
      expect(result).toStrictEqual(checkNewName("fresh.md"));
    });

    test("a name that is SKILL is refused with checkNewName's message", async () => {
      const repo = await loadNamed({ "notes/topic.md": "Topic." });
      const result = checkRenameName(noteAt(repo, { path: "notes/topic.md" }), {
        repo,
        newName: "SKILL",
      });
      expect(result).toStrictEqual(checkNewName("SKILL"));
    });

    test("a blank name is refused with checkNewName's message", async () => {
      const repo = await loadNamed({ "notes/topic.md": "Topic." });
      const result = checkRenameName(noteAt(repo, { path: "notes/topic.md" }), {
        repo,
        newName: "   ",
      });
      expect(result).toStrictEqual(checkNewName("   "));
    });

    test("checkNewName runs before the same-name check", async () => {
      const repo = await loadNamed({ "notes/Skill.md": "Skill." });
      const result = checkRenameName(noteAt(repo, { path: "notes/Skill.md" }), {
        repo,
        newName: "skill",
      });
      expect(result).toStrictEqual(checkNewName("skill"));
    });
  });

  describe("rule 4: the new name differs from the note's name only in case", () => {
    test("a new name that differs only in case is refused", async () => {
      const repo = await loadNamed({ "notes/topic.md": "Topic." });
      const result = checkRenameName(noteAt(repo, { path: "notes/topic.md" }), {
        repo,
        newName: "Topic",
      });
      expect(result).toStrictEqual({
        ok: false,
        error: '"Topic" is the name the note has now, apart from case. Pick another name.',
      });
    });

    test("a new name equal to the note's name is refused by the same rule", async () => {
      const repo = await loadNamed({ "notes/topic.md": "Topic." });
      const result = checkRenameName(noteAt(repo, { path: "notes/topic.md" }), {
        repo,
        newName: "topic",
      });
      expect(result).toStrictEqual({
        ok: false,
        error: '"topic" is the name the note has now, apart from case. Pick another name.',
      });
    });

    test("names that differ only in Unicode form are the same name", async () => {
      const repo = await loadNamed({ "notes/café.md": "Cafe." });
      const result = checkRenameName(noteAt(repo, { path: "notes/café.md" }), {
        repo,
        newName: "CAFÉ",
      });
      expect(result).toStrictEqual({
        ok: false,
        error: '"CAFÉ" is the name the note has now, apart from case. Pick another name.',
      });
    });

    test("the same-name check runs before the name-in-use check", async () => {
      const repo = await loadNamed({ "notes/topic.md": "Topic." });
      const result = checkRenameName(noteAt(repo, { path: "notes/topic.md" }), {
        repo,
        newName: "Topic",
      });
      expect(result).toStrictEqual({
        ok: false,
        error: '"Topic" is the name the note has now, apart from case. Pick another name.',
      });
    });
  });

  describe("rule 5: findNote finds the new name in use", () => {
    test("a new name that another note's filename uses is refused with that note's path", async () => {
      const repo = await loadNamed({
        "notes/old.md": "Old.",
        "notes/new.md": "New.",
      });
      const result = checkRenameName(noteAt(repo, { path: "notes/old.md" }), {
        repo,
        newName: "new",
      });
      expect(result).toStrictEqual({
        ok: false,
        error: 'The name "new" is already used by notes/new.md.',
      });
    });

    test("a new name that another note's alias uses is refused with that note's path", async () => {
      const repo = await loadNamed({
        "notes/old.md": "Old.",
        "notes/guide.md": "---\naliases: [handbook]\n---\nGuide.",
      });
      const result = checkRenameName(noteAt(repo, { path: "notes/old.md" }), {
        repo,
        newName: "handbook",
      });
      expect(result).toStrictEqual({
        ok: false,
        error: 'The name "handbook" is already used by notes/guide.md.',
      });
    });

    test("a new name that this note's own alias uses is refused with this note's path", async () => {
      const repo = await loadNamed({
        "notes/topic.md": "---\naliases: [headline]\n---\nTopic.",
      });
      const result = checkRenameName(noteAt(repo, { path: "notes/topic.md" }), {
        repo,
        newName: "headline",
      });
      expect(result).toStrictEqual({
        ok: false,
        error: 'The name "headline" is already used by notes/topic.md.',
      });
    });

    test("a new name that several notes use is refused with all their paths in findNote's order", async () => {
      const repo = await loadNamed({
        "notes/old.md": "Old.",
        "notes/a/guide.md": "---\naliases: [handbook]\n---\nGuide.",
        "notes/b/manual.md": "---\naliases: [handbook]\n---\nManual.",
      });
      const result = checkRenameName(noteAt(repo, { path: "notes/old.md" }), {
        repo,
        newName: "handbook",
      });
      expect(result).toStrictEqual({
        ok: false,
        error: 'The name "handbook" is already used by notes/a/guide.md, notes/b/manual.md.',
      });
    });
  });
});
