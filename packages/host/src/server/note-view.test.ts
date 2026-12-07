import { describe, expect, test } from "vite-plus/test";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { loadRepo } from "@zambil/core/load-repo";
import type { Note } from "@zambil/core/note";
import { noteView } from "./note-view.ts";
import type { RenderWording } from "@zambil/core/render-wording";
import { writeTestRepo } from "@zambil/core/write-test-repo";

const wording: RenderWording = {
  openNote: (target: string) => "open " + target,
  openExpired: (target: string) => "expired " + target,
  loadCommand: (target: string) => "load " + target,
};

const currentDay = new Date(2026, 11, 7);

async function loadFixture(files: Record<string, string>): Promise<ConfigurationRepo> {
  const root = await writeTestRepo(files);
  const loaded = loadRepo(root);
  if (!loaded.ok) throw new Error("fixture did not load: " + loaded.error.message);
  return loaded.value;
}

interface NoteAtOptions {
  notePath: string;
}

function noteAt(repo: ConfigurationRepo, options: NoteAtOptions): Note {
  const found = repo.notes.find((note) => note.path === options.notePath);
  if (found === undefined) throw new Error("no note at " + options.notePath);
  return found;
}

describe("noteView extra branches", () => {
  test("a link to a name no note has is unresolved and goes nowhere", async () => {
    const repo = await loadFixture({
      "host.md": "---\ndescription: The host.\n---\nSee [[nowhere]].\n",
    });
    const host = noteAt(repo, { notePath: "host.md" });
    const view = noteView(host, {
      repo,
      content: "See [[nowhere]].\n",
      now: currentDay,
      wording,
    });
    expect(view.html).toMatch(/nowhere/);
    expect(view.html).not.toMatch(/\/path\//);
  });

  test("name, path, hooks and triggers are the note's own", async () => {
    const content =
      "---\ndescription: Hooked.\nhooks: [session-start]\ntriggers: [ship it]\n---\nHooked content.\n";
    const repo = await loadFixture({ "hooked.md": content });
    const hooked = noteAt(repo, { notePath: "hooked.md" });
    const view = noteView(hooked, { repo, content, now: currentDay, wording });
    expect({
      name: view.name,
      path: view.path,
      hooks: view.hooks,
      triggers: view.triggers,
    }).toStrictEqual({
      name: "hooked",
      path: "hooked.md",
      hooks: ["session-start"],
      triggers: ["ship it"],
    });
  });

  test("problems of other notes are left out of a note's view", async () => {
    const repo = await loadFixture({
      "host.md": "---\ndescription: The host.\n---\nHost content.\n",
      "one/shared.md": "---\ndescription: First.\n---\nFirst.\n",
      "two/shared.md": "---\ndescription: Second.\n---\nSecond.\n",
    });
    const host = noteAt(repo, { notePath: "host.md" });
    expect(repo.problems.length).toBeGreaterThan(0);
    const view = noteView(host, {
      repo,
      content: "---\ndescription: The host.\n---\nHost content.\n",
      now: currentDay,
      wording,
    });
    expect(view.problems).toStrictEqual([]);
  });
});
