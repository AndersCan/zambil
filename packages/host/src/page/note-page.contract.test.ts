import { describe, expect, it } from "vite-plus/test";
import { notePage } from "./note-page.ts";

describe("notePage contract", () => {
  it("view.html is placed unescaped inside an article", () => {
    const page = notePage(
      {
        name: "plain",
        path: "notes/plain.md",
        html: '<em class="x">hi</em> &amp; <b>bold</b>',
        agentText: "text",
        agentStatus: "shown",
        hooks: [],
        triggers: [],
        expiry: "never",
        problems: [],
      },
      { editHref: "/edit/notes%2Fplain.md" },
    );
    expect(page).toMatch(
      /<article[^>]*>[\s\S]*<em class="x">hi<\/em> &amp; <b>bold<\/b>[\s\S]*<\/article>/,
    );
  });

  it("agent text is shown in a pre inside the aside, escaped", () => {
    const page = notePage(
      {
        name: "plain",
        path: "notes/plain.md",
        html: "<p>x</p>",
        agentText: '<i>"q" & z</i>',
        agentStatus: "shown",
        hooks: [],
        triggers: [],
        expiry: "never",
        problems: [],
      },
      { editHref: "/edit/notes%2Fplain.md" },
    );
    expect(page).toMatch(/<aside[\s\S]*<pre[^>]*>[\s\S]*&lt;i/);
    expect(page).toMatch(/&amp; z[\s\S]*<\/pre>[\s\S]*<\/aside>/);
    expect(page).not.toMatch(/<i>/);
    expect(page).not.toMatch(/"q"/);
  });

  it("agent status shown appears in the aside", () => {
    const page = notePage(
      {
        name: "plain",
        path: "notes/plain.md",
        html: "<p>x</p>",
        agentText: "text",
        agentStatus: "shown",
        hooks: [],
        triggers: [],
        expiry: "never",
        problems: [],
      },
      { editHref: "/edit/notes%2Fplain.md" },
    );
    expect(page).toMatch(/<aside[\s\S]*shown[\s\S]*<\/aside>/);
  });

  it("agent status expired appears in the aside", () => {
    const page = notePage(
      {
        name: "plain",
        path: "notes/plain.md",
        html: "<p>x</p>",
        agentText: "text",
        agentStatus: "expired",
        hooks: [],
        triggers: [],
        expiry: "never",
        problems: [],
      },
      { editHref: "/edit/notes%2Fplain.md" },
    );
    expect(page).toMatch(/<aside[\s\S]*expired[\s\S]*<\/aside>/);
  });

  it("agent status unresolved appears in the aside", () => {
    const page = notePage(
      {
        name: "plain",
        path: "notes/plain.md",
        html: "<p>x</p>",
        agentText: "text",
        agentStatus: "unresolved",
        hooks: [],
        triggers: [],
        expiry: "never",
        problems: [],
      },
      { editHref: "/edit/notes%2Fplain.md" },
    );
    expect(page).toMatch(/<aside[\s\S]*unresolved[\s\S]*<\/aside>/);
  });

  it("path is escaped", () => {
    const page = notePage(
      {
        name: "plain",
        path: '<i>"q" & z</i>',
        html: "<p>x</p>",
        agentText: "text",
        agentStatus: "shown",
        hooks: [],
        triggers: [],
        expiry: "never",
        problems: [],
      },
      { editHref: "/edit/notes%2Fplain.md" },
    );
    expect(page).toMatch(/&lt;i/);
    expect(page).toMatch(/&amp; z/);
    expect(page).not.toMatch(/<i>/);
    expect(page).not.toMatch(/"q"/);
  });

  it("name is escaped", () => {
    const page = notePage(
      {
        name: '<i>"q" & z</i>',
        path: "notes/plain.md",
        html: "<p>x</p>",
        agentText: "text",
        agentStatus: "shown",
        hooks: [],
        triggers: [],
        expiry: "never",
        problems: [],
      },
      { editHref: "/edit/notes%2Fplain.md" },
    );
    expect(page).not.toMatch(/<i>/);
    expect(page).not.toMatch(/"q"/);
  });

  it("each hook is escaped", () => {
    const page = notePage(
      {
        name: "plain",
        path: "notes/plain.md",
        html: "<p>x</p>",
        agentText: "text",
        agentStatus: "shown",
        hooks: ['<i>"q" & z</i>'],
        triggers: [],
        expiry: "never",
        problems: [],
      },
      { editHref: "/edit/notes%2Fplain.md" },
    );
    expect(page).toMatch(/&lt;i/);
    expect(page).toMatch(/&amp; z/);
    expect(page).not.toMatch(/<i>/);
    expect(page).not.toMatch(/"q"/);
  });

  it("each trigger is escaped", () => {
    const page = notePage(
      {
        name: "plain",
        path: "notes/plain.md",
        html: "<p>x</p>",
        agentText: "text",
        agentStatus: "shown",
        hooks: [],
        triggers: ['<i>"q" & z</i>'],
        expiry: "never",
        problems: [],
      },
      { editHref: "/edit/notes%2Fplain.md" },
    );
    expect(page).toMatch(/&lt;i/);
    expect(page).toMatch(/&amp; z/);
    expect(page).not.toMatch(/<i>/);
    expect(page).not.toMatch(/"q"/);
  });

  it("expiry is escaped", () => {
    const page = notePage(
      {
        name: "plain",
        path: "notes/plain.md",
        html: "<p>x</p>",
        agentText: "text",
        agentStatus: "shown",
        hooks: [],
        triggers: [],
        expiry: 'unreadable: <i>"q" & z</i>',
        problems: [],
      },
      { editHref: "/edit/notes%2Fplain.md" },
    );
    expect(page).toMatch(/&lt;i/);
    expect(page).toMatch(/&amp; z/);
    expect(page).not.toMatch(/<i>/);
    expect(page).not.toMatch(/"q"/);
  });

  it("each problem shows as severity: message", () => {
    const page = notePage(
      {
        name: "plain",
        path: "notes/plain.md",
        html: "<p>x</p>",
        agentText: "text",
        agentStatus: "shown",
        hooks: [],
        triggers: [],
        expiry: "never",
        problems: [
          { severity: "error", path: "notes/plain.md", message: "missing hook" },
          { severity: "warning", path: "notes/plain.md", message: "stale link" },
        ],
      },
      { editHref: "/edit/notes%2Fplain.md" },
    );
    expect(page).toMatch(/error: missing hook/);
    expect(page).toMatch(/warning: stale link/);
  });

  it("problem message is escaped", () => {
    const page = notePage(
      {
        name: "plain",
        path: "notes/plain.md",
        html: "<p>x</p>",
        agentText: "text",
        agentStatus: "shown",
        hooks: [],
        triggers: [],
        expiry: "never",
        problems: [{ severity: "error", path: "notes/plain.md", message: '<i>"q" & z</i>' }],
      },
      { editHref: "/edit/notes%2Fplain.md" },
    );
    expect(page).toMatch(/error: &lt;i/);
    expect(page).toMatch(/&amp; z/);
    expect(page).not.toMatch(/<i>/);
    expect(page).not.toMatch(/"q"/);
  });

  it("an empty list shows none", () => {
    const page = notePage(
      {
        name: "plain",
        path: "notes/plain.md",
        html: "<p>x</p>",
        agentText: "text",
        agentStatus: "shown",
        hooks: [],
        triggers: [],
        expiry: "never",
        problems: [],
      },
      { editHref: "/edit/notes%2Fplain.md" },
    );
    expect((page.match(/none/g) ?? []).length).toBeGreaterThanOrEqual(3);
  });
});

describe("notePage edit link", () => {
  it("opens with a link to the editor, escaped", () => {
    const page = notePage(
      {
        name: "plain",
        path: "notes/plain.md",
        html: "",
        agentText: "",
        agentStatus: "shown",
        hooks: [],
        triggers: [],
        expiry: "never",
        problems: [],
      },
      { editHref: '/edit/a"b' },
    );
    expect(page.split("\n")[0]).toStrictEqual(
      '<p class="note-actions"><a href="/edit/a&quot;b">Edit</a></p>',
    );
  });
});
