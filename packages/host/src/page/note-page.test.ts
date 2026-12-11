import { describe, expect, it } from "vite-plus/test";
import { notePage } from "./note-page.ts";

describe("notePage", () => {
  it("renders empty lists as none and the whole page exactly", () => {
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
    expect(page)
      .toStrictEqual(`<p class="note-actions"><a href="/edit/notes%2Fplain.md">Edit</a></p>
<div class="note">
<article><p>x</p></article>
<aside>
<p>path: notes/plain.md</p>
<p>agent status: shown</p>
<pre>text</pre>
<h2>hooks</h2>
<p>none</p>
<h2>triggers</h2>
<p>none</p>
<p>expiry: never</p>
<h2>problems</h2>
<p>none</p>
</aside>
</div>`);
  });

  it("shows the saved notice above the note only when saved is set", () => {
    const view = {
      name: "plain",
      path: "notes/plain.md",
      html: "<p>x</p>",
      agentText: "text",
      agentStatus: "shown" as const,
      hooks: [],
      triggers: [],
      expiry: "never",
      problems: [],
    };
    const saved = notePage(view, { editHref: "/e", saved: true });
    const plain = notePage(view, { editHref: "/e" });
    expect(saved).toStrictEqual(`<p class="notice" role="status">Saved.</p>\n${plain}`);
    expect(notePage(view, { editHref: "/e", saved: false })).toStrictEqual(plain);
  });

  it("shows only the saved notice when saved is set", () => {
    const view = {
      name: "plain",
      path: "notes/plain.md",
      html: "<p>x</p>",
      agentText: "text",
      agentStatus: "shown" as const,
      hooks: [],
      triggers: [],
      expiry: "never",
      problems: [],
    };
    const plain = notePage(view, { editHref: "/e" });
    const shown = notePage(view, { editHref: "/e", saved: true });
    expect(shown).toStrictEqual(`<p class="notice" role="status">Saved.</p>\n${plain}`);
    expect(notePage(view, { editHref: "/e", saved: false })).toStrictEqual(plain);
  });

  it("renders non-empty hooks, triggers and problems as items, not none", () => {
    const page = notePage(
      {
        name: "plain",
        path: "notes/plain.md",
        html: "<p>x</p>",
        agentText: "text",
        agentStatus: "unresolved",
        hooks: ["on-save"],
        triggers: ["daily"],
        expiry: "in 3 days",
        problems: [{ severity: "warning", path: "notes/plain.md", message: "stale link" }],
      },
      { editHref: "/edit/notes%2Fplain.md" },
    );
    expect(page)
      .toStrictEqual(`<p class="note-actions"><a href="/edit/notes%2Fplain.md">Edit</a></p>
<div class="note">
<article><p>x</p></article>
<aside>
<p>path: notes/plain.md</p>
<p>agent status: unresolved</p>
<pre>text</pre>
<h2>hooks</h2>
<ul><li>on-save</li></ul>
<h2>triggers</h2>
<ul><li>daily</li></ul>
<p>expiry: in 3 days</p>
<h2>problems</h2>
<ul><li>warning: stale link</li></ul>
</aside>
</div>`);
  });

  it("escapes a single quote in a hook as an entity", () => {
    const page = notePage(
      {
        name: "plain",
        path: "notes/plain.md",
        html: "<p>x</p>",
        agentText: "text",
        agentStatus: "shown",
        hooks: ["it's"],
        triggers: [],
        expiry: "never",
        problems: [],
      },
      { editHref: "/edit/notes%2Fplain.md" },
    );
    expect(page).toMatch(/<ul><li>it&#39;s<\/li><\/ul>/);
    expect(page).not.toMatch(/it's/);
  });

  it("shows the expired agent status as its own paragraph", () => {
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
    expect(page).toMatch(/<p>agent status: expired<\/p>/);
  });

  it("puts an escaped Rename link after Edit and the backlinks HTML as is under the note", () => {
    const view = {
      name: "plain",
      path: "notes/plain.md",
      html: "<p>x</p>",
      agentText: "text",
      agentStatus: "shown" as const,
      hooks: [],
      triggers: [],
      expiry: "never",
      problems: [],
    };
    const page = notePage(view, {
      editHref: "/e",
      renameHref: '/r?a="b"',
      backlinks: "<section>in</section>",
    });
    const plain = notePage(view, { editHref: "/e" });
    const expected = plain
      .replace("Edit</a></p>", 'Edit</a> <a href="/r?a=&quot;b&quot;">Rename</a></p>')
      .replace("<article><p>x</p></article>", "<article><p>x</p><section>in</section></article>");
    expect(page).toStrictEqual(expected);
  });

  it("writes the size and usage lines, escaped, right after the path line", () => {
    const view = {
      name: "plain",
      path: "notes/plain.md",
      html: "<p>x</p>",
      agentText: "text",
      agentStatus: "shown" as const,
      hooks: [],
      triggers: [],
      expiry: "never",
      problems: [],
    };
    const page = notePage(view, {
      editHref: "/e",
      usage: { size: "3 words <b>", usage: "used 1 time & 'more'" },
    });
    const plain = notePage(view, { editHref: "/e" });
    const expected = plain.replace(
      "<p>path: notes/plain.md</p>\n",
      "<p>path: notes/plain.md</p>\n<p>size: 3 words &lt;b&gt;</p>\n<p>usage: used 1 time &amp; &#39;more&#39;</p>\n",
    );
    expect(page).toStrictEqual(expected);
  });

  it("writes no size or usage line when usage is absent", () => {
    const view = {
      name: "plain",
      path: "notes/plain.md",
      html: "<p>x</p>",
      agentText: "text",
      agentStatus: "shown" as const,
      hooks: [],
      triggers: [],
      expiry: "never",
      problems: [],
    };
    const page = notePage(view, { editHref: "/e", usage: undefined });
    expect(page).toStrictEqual(notePage(view, { editHref: "/e" }));
    expect(page).not.toMatch(/size:|usage:/);
  });
});
