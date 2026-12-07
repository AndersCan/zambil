import { describe, expect, test } from "vite-plus/test";
import type { Expiry, Note } from "@zambil/core/note";
import { checkWidgets } from "@zambil/core/check-widgets";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { loadRepo } from "@zambil/core/load-repo";
import { noteView } from "./note-view.ts";
import { renderNote } from "@zambil/core/render-note";
import type { RenderWording } from "@zambil/core/render-wording";
import { writeTestRepo } from "@zambil/core/write-test-repo";

const wording: RenderWording = {
  openNote: (target: string) => "open " + target,
  openExpired: (target: string) => "expired " + target,
  loadCommand: (target: string) => "load " + target,
};

const currentDay = new Date(2026, 11, 7);

interface NoteAtOptions {
  notePath: string;
}

async function loadFixture(files: Record<string, string>): Promise<ConfigurationRepo> {
  const root = await writeTestRepo(files);
  const loaded = loadRepo(root);
  if (!loaded.ok) throw new Error("fixture did not load: " + loaded.error.message);
  return loaded.value;
}

function noteAt(repo: ConfigurationRepo, options: NoteAtOptions): Note {
  const found = repo.notes.find((note) => note.path === options.notePath);
  if (found === undefined) throw new Error("no note at " + options.notePath);
  return found;
}

function expiryText(expiry: Expiry): string {
  if (expiry.kind === "at") return expiry.time.toISOString();
  if (expiry.kind === "unreadable") return "unreadable: " + expiry.text;
  return "never";
}

describe("noteView", () => {
  test("a link to one note goes to its page at /path/ with the note path", async () => {
    const repo = await loadFixture({
      "host.md": "---\ndescription: The host.\n---\nSee [[guest]].\n",
      "guest.md": "---\ndescription: A guest.\n---\nGuest content.\n",
    });
    const host = noteAt(repo, { notePath: "host.md" });
    const view = noteView(host, { repo, content: "See [[guest]].\n", now: currentDay, wording });
    expect(view.html).toMatch(/\/path\/guest\.md/);
  });

  test("a link path is encoded with encodeURIComponent, so & < and spaces are escaped", async () => {
    const repo = await loadFixture({
      "host.md": "---\ndescription: The host.\n---\nSee [[a&b <c>]].\n",
      "a&b <c>.md": "---\ndescription: Odd name.\n---\nOdd content.\n",
    });
    const host = noteAt(repo, { notePath: "host.md" });
    const view = noteView(host, { repo, content: "See [[a&b <c>]].\n", now: currentDay, wording });
    expect(view.html).toMatch(/\/path\/a%26b%20%3Cc%3E\.md/);
    expect(view.html).not.toMatch(/\/path\/a&b/);
  });

  test("a link to a name that two notes share is unresolved and goes nowhere", async () => {
    const repo = await loadFixture({
      "host.md": "---\ndescription: The host.\n---\nSee [[shared]].\n",
      "one/shared.md": "---\ndescription: First.\n---\nFirst.\n",
      "two/shared.md": "---\ndescription: Second.\n---\nSecond.\n",
    });
    const host = noteAt(repo, { notePath: "host.md" });
    const view = noteView(host, { repo, content: "See [[shared]].\n", now: currentDay, wording });
    expect(view.html).toMatch(/shared/);
    expect(view.html).not.toMatch(/\/path\//);
  });

  test("agent text and status of a plain note are what renderNote gives", async () => {
    const repo = await loadFixture({
      "guest.md": "---\ndescription: A guest.\n---\nGuest content.\n",
    });
    const guest = noteAt(repo, { notePath: "guest.md" });
    const content = "---\ndescription: A guest.\n---\nGuest content.\n";
    const expected = renderNote(repo, {
      target: guest.name,
      now: currentDay,
      wording,
      expired: "warn",
    });
    const view = noteView(guest, { repo, content, now: currentDay, wording });
    expect({ agentText: view.agentText, agentStatus: view.agentStatus }).toStrictEqual({
      agentText: expected.text,
      agentStatus: expected.status,
    });
  });

  test("agent text and status of an expired note are what renderNote gives with expired warn", async () => {
    const repo = await loadFixture({
      "stale.md": "---\ndescription: Stale.\nexpires: 2026-11-28\n---\nOld content.\n",
    });
    const stale = noteAt(repo, { notePath: "stale.md" });
    const content = "---\ndescription: Stale.\nexpires: 2026-11-28\n---\nOld content.\n";
    const expected = renderNote(repo, {
      target: stale.name,
      now: currentDay,
      wording,
      expired: "warn",
    });
    const view = noteView(stale, { repo, content, now: currentDay, wording });
    expect({ agentText: view.agentText, agentStatus: view.agentStatus }).toStrictEqual({
      agentText: expected.text,
      agentStatus: "expired",
    });
    expect(expected.status).toBe("expired");
  });

  test("problems are the repo's problems for the note path, then the widget problems of content", async () => {
    const repo = await loadFixture({
      "host.md": "---\ndescription: The host.\n---\nSee [[shared]].\n",
      "one/shared.md": "---\ndescription: First.\n---\nFirst.\n",
      "two/shared.md": "---\ndescription: Second.\n---\nSecond.\n",
    });
    const shared = noteAt(repo, { notePath: "one/shared.md" });
    const content = "```zambil-questions\n- 1\n";
    const repoProblems = repo.problems.filter((problem) => problem.path === shared.path);
    const widgetProblems = checkWidgets(content, { path: shared.path });
    expect(widgetProblems.length).toBeGreaterThan(0);
    const view = noteView(shared, { repo, content, now: currentDay, wording });
    expect(view.problems).toStrictEqual([...repoProblems, ...widgetProblems]);
  });

  test("expiry is never for a note with no expires value", async () => {
    const repo = await loadFixture({
      "guest.md": "---\ndescription: A guest.\n---\nGuest content.\n",
    });
    const guest = noteAt(repo, { notePath: "guest.md" });
    const view = noteView(guest, {
      repo,
      content: "---\ndescription: A guest.\n---\nGuest content.\n",
      now: currentDay,
      wording,
    });
    expect({ expiry: view.expiry, expected: expiryText(guest.expiry) }).toStrictEqual({
      expiry: "never",
      expected: "never",
    });
  });

  test("expiry is the ISO time of a note with a readable expires date", async () => {
    const repo = await loadFixture({
      "dated.md": "---\ndescription: Dated.\nexpires: 2027-01-15\n---\nDated content.\n",
    });
    const dated = noteAt(repo, { notePath: "dated.md" });
    const view = noteView(dated, {
      repo,
      content: "---\ndescription: Dated.\nexpires: 2027-01-15\n---\nDated content.\n",
      now: currentDay,
      wording,
    });
    expect(view.expiry).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(view.expiry).toBe(expiryText(dated.expiry));
  });

  test("expiry of an unreadable expires value is unreadable with its text, unescaped", async () => {
    const repo = await loadFixture({
      "odd.md": "---\ndescription: Odd.\nexpires: soon & <later>\n---\nOdd content.\n",
    });
    const odd = noteAt(repo, { notePath: "odd.md" });
    const view = noteView(odd, {
      repo,
      content: "---\ndescription: Odd.\nexpires: soon & <later>\n---\nOdd content.\n",
      now: currentDay,
      wording,
    });
    expect(view.expiry).toMatch(/^unreadable: /);
    expect(view.expiry).toMatch(/soon & <later>/);
    expect(view.expiry).toBe(expiryText(odd.expiry));
  });
});
