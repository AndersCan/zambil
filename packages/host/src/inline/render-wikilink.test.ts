import { describe, expect, test } from "vite-plus/test";
import type { LinkResolver } from "../blocks/block.ts";
import { renderWikilink } from "./render-wikilink.ts";

const known = new Map<string, string>([
  ["deploy", "/notes/deploy"],
  ["ops-notes", "/notes/ops-notes"],
]);
const links: LinkResolver = (name) => known.get(name);
const nothing: LinkResolver = () => undefined;

describe("renderWikilink", () => {
  test("a resolved target with no pipe shows the target", () => {
    expect(renderWikilink("deploy", { embed: false, links })).toEqual(
      '<a class="internal-link" href="/notes/deploy">deploy</a>',
    );
  });

  test("the pipe text is shown and the note name resolves from a folder and .md path", () => {
    expect(renderWikilink("ops/ops-notes.md|Notes", { embed: false, links })).toEqual(
      '<a class="internal-link" href="/notes/ops-notes">Notes</a>',
    );
  });

  test("a whitespace-only pipe text falls back to the trimmed target", () => {
    expect(renderWikilink("  deploy |   ", { embed: false, links })).toEqual(
      '<a class="internal-link" href="/notes/deploy">deploy</a>',
    );
  });

  test("the fallback shown text keeps the heading part of the target", () => {
    expect(renderWikilink("deploy#Steps", { embed: false, links })).toEqual(
      '<a class="internal-link" href="/notes/deploy#steps">deploy#Steps</a>',
    );
  });

  test("a heading with a folder-free note name and a later pipe keeps later pipes in text", () => {
    expect(renderWikilink("deploy#Rollback|x|y", { embed: false, links })).toEqual(
      '<a class="internal-link" href="/notes/deploy#rollback">x|y</a>',
    );
  });

  test("an unresolved note with a heading has no href", () => {
    expect(renderWikilink("missing#Steps", { embed: false, links: nothing })).toEqual(
      '<a class="internal-link is-unresolved">missing#Steps</a>',
    );
  });

  test("a heading that slugs to nothing still appends a bare # to the address", () => {
    expect(renderWikilink("deploy#!!!", { embed: false, links })).toEqual(
      '<a class="internal-link" href="/notes/deploy#">deploy#!!!</a>',
    );
  });

  test("an empty-name link with a heading links to the page anchor and never asks the resolver", () => {
    let asked = false;
    const spy: LinkResolver = () => {
      asked = true;
      return "/should-not-be-used";
    };
    expect(renderWikilink("#Set up", { embed: false, links: spy })).toEqual(
      '<a class="internal-link" href="#set-up">#Set up</a>',
    );
    expect(asked).toBe(false);
  });

  test("an embed of an unresolved note puts internal-embed before is-unresolved", () => {
    expect(renderWikilink("missing|Shown", { embed: true, links: nothing })).toEqual(
      '<a class="internal-link internal-embed is-unresolved">Shown</a>',
    );
  });

  test("an embed with a heading keeps the embed class and the anchor", () => {
    expect(renderWikilink("deploy#Steps", { embed: true, links })).toEqual(
      '<a class="internal-link internal-embed" href="/notes/deploy#steps">deploy#Steps</a>',
    );
  });

  test("an empty string gives a self-anchor link with empty text", () => {
    expect(renderWikilink("", { embed: false, links: nothing })).toEqual(
      '<a class="internal-link" href="#"></a>',
    );
  });

  test("a resolved address with markup characters is escaped in href", () => {
    const odd: LinkResolver = () => `/a?b="c"`;
    expect(renderWikilink("deploy#Top", { embed: false, links: odd })).toEqual(
      '<a class="internal-link" href="/a?b=&quot;c&quot;#top">deploy#Top</a>',
    );
  });

  test("shown text with markup characters is escaped, quotes included", () => {
    expect(renderWikilink(`deploy|<b>"hi"</b>`, { embed: false, links })).toEqual(
      '<a class="internal-link" href="/notes/deploy">&lt;b&gt;&quot;hi&quot;&lt;/b&gt;</a>',
    );
  });

  test("a pipe at the start leaves an empty target, which links to the current page", () => {
    expect(renderWikilink("|alias", { embed: false, links })).toEqual(
      '<a class="internal-link" href="#">alias</a>',
    );
  });
});
