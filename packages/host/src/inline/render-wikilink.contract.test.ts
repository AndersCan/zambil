import { describe, expect, test } from "vite-plus/test";
import type { LinkResolver } from "../blocks/block.ts";
import { renderWikilink } from "./render-wikilink.ts";

const known = new Map<string, string>([["deploy", "/notes/deploy"]]);
const links: LinkResolver = (name) => known.get(name);

const nothing: LinkResolver = () => undefined;

describe("renderWikilink contract", () => {
  describe("target and shown text", () => {
    test("a bare target resolves and is shown as itself", () => {
      expect(renderWikilink("deploy", { embed: false, links })).toEqual(
        '<a class="internal-link" href="/notes/deploy">deploy</a>',
      );
    });

    test("the text after the first pipe is shown, and the note name is parseLinkTarget of the target", () => {
      expect(renderWikilink("ops/deploy.md|deploy it", { embed: false, links })).toEqual(
        '<a class="internal-link" href="/notes/deploy">deploy it</a>',
      );
    });

    test("the shown text is everything after the first pipe, later pipes included", () => {
      expect(renderWikilink("deploy|a|b", { embed: false, links })).toEqual(
        '<a class="internal-link" href="/notes/deploy">a|b</a>',
      );
    });

    test("the shown text after the pipe is trimmed", () => {
      expect(renderWikilink("deploy| spaced text  ", { embed: false, links })).toEqual(
        '<a class="internal-link" href="/notes/deploy">spaced text</a>',
      );
    });

    test("a target with surrounding spaces is trimmed for the name and for the shown text", () => {
      expect(renderWikilink(" deploy ", { embed: false, links })).toEqual(
        '<a class="internal-link" href="/notes/deploy">deploy</a>',
      );
    });

    test("an empty part after the pipe falls back to the trimmed target", () => {
      expect(renderWikilink("deploy|", { embed: false, links })).toEqual(
        '<a class="internal-link" href="/notes/deploy">deploy</a>',
      );
    });

    test("whitespace-only text after the pipe falls back to the trimmed target", () => {
      expect(renderWikilink("deploy|   ", { embed: false, links })).toEqual(
        '<a class="internal-link" href="/notes/deploy">deploy</a>',
      );
    });

    test("the fallback shown text is the whole trimmed target, not the note name", () => {
      expect(renderWikilink("ops/deploy.md", { embed: false, links })).toEqual(
        '<a class="internal-link" href="/notes/deploy">ops/deploy.md</a>',
      );
    });
  });

  describe("heading", () => {
    test("a #heading in the target appends # and parseLinkTarget-independent heading slug to the address", () => {
      expect(renderWikilink("deploy#Set up: Step 2!", { embed: false, links })).toEqual(
        '<a class="internal-link" href="/notes/deploy#set-up-step-2">deploy#Set up: Step 2!</a>',
      );
    });

    test("the heading slug drops leading and trailing dashes and keeps Unicode letters", () => {
      expect(renderWikilink("deploy#-- Café & Crème --", { embed: false, links })).toEqual(
        '<a class="internal-link" href="/notes/deploy#café-crème">deploy#-- Café &amp; Crème --</a>',
      );
    });

    test("a #heading in the target before the pipe is used; the pipe text is shown", () => {
      expect(renderWikilink("deploy#Intro|see intro", { embed: false, links })).toEqual(
        '<a class="internal-link" href="/notes/deploy#intro">see intro</a>',
      );
    });

    test("the heading is the text after the first #, so later # stay in it and slug to dashes", () => {
      expect(renderWikilink("deploy#a#b", { embed: false, links })).toEqual(
        '<a class="internal-link" href="/notes/deploy#a-b">deploy#a#b</a>',
      );
    });

    test("an empty heading after # counts as none: the href is the bare address", () => {
      expect(renderWikilink("deploy#", { embed: false, links })).toEqual(
        '<a class="internal-link" href="/notes/deploy">deploy#</a>',
      );
    });

    test("a whitespace-only heading is trimmed to empty and counts as none", () => {
      expect(renderWikilink("deploy#   ", { embed: false, links })).toEqual(
        '<a class="internal-link" href="/notes/deploy">deploy#</a>',
      );
    });

    test("a target with an empty name and a heading resolves with href # + heading slug", () => {
      expect(renderWikilink("#Intro", { embed: false, links: nothing })).toEqual(
        '<a class="internal-link" href="#intro">#Intro</a>',
      );
    });

    test("a target with an empty name and no heading resolves with href #", () => {
      expect(renderWikilink("#", { embed: false, links: nothing })).toEqual(
        '<a class="internal-link" href="#">#</a>',
      );
    });
  });

  describe("unresolved", () => {
    test("an unresolved target has the is-unresolved class and no href", () => {
      expect(renderWikilink("missing", { embed: false, links })).toEqual(
        '<a class="internal-link is-unresolved">missing</a>',
      );
    });

    test("an unresolved target with a heading has no href and shows the pipe text", () => {
      expect(renderWikilink("missing#Intro|Intro here", { embed: false, links })).toEqual(
        '<a class="internal-link is-unresolved">Intro here</a>',
      );
    });

    test("a blank target has an empty name, which resolves with href # and empty shown text", () => {
      expect(renderWikilink(" ", { embed: false, links: nothing })).toEqual(
        '<a class="internal-link" href="#"></a>',
      );
    });
  });

  describe("embed", () => {
    test("an embed adds internal-embed after internal-link on a resolved target", () => {
      expect(renderWikilink("deploy", { embed: true, links })).toEqual(
        '<a class="internal-link internal-embed" href="/notes/deploy">deploy</a>',
      );
    });

    test("an embed adds internal-embed before is-unresolved on an unresolved target", () => {
      expect(renderWikilink("missing", { embed: true, links })).toEqual(
        '<a class="internal-link internal-embed is-unresolved">missing</a>',
      );
    });
  });

  describe("escaping", () => {
    test("the shown text is escaped with escapeHtml", () => {
      expect(renderWikilink(`deploy|Tom & "Jerry" <3 'x'`, { embed: false, links })).toEqual(
        '<a class="internal-link" href="/notes/deploy">Tom &amp; &quot;Jerry&quot; &lt;3 &#39;x&#39;</a>',
      );
    });

    test("the href is escaped with escapeHtml", () => {
      const odd: LinkResolver = (name) => (name === "deploy" ? `/n?q="a"&b=<c>'` : undefined);
      expect(renderWikilink("deploy", { embed: false, links: odd })).toEqual(
        '<a class="internal-link" href="/n?q=&quot;a&quot;&amp;b=&lt;c&gt;&#39;">deploy</a>',
      );
    });

    test("the shown text is escaped in one pass: an existing &lt; becomes &amp;lt;", () => {
      expect(renderWikilink("deploy|&lt;", { embed: false, links })).toEqual(
        '<a class="internal-link" href="/notes/deploy">&amp;lt;</a>',
      );
    });
  });
});
