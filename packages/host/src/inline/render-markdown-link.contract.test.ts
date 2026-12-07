import { describe, expect, test } from "vite-plus/test";
import type { LinkResolver } from "../blocks/block.ts";
import { renderMarkdownLink } from "./render-markdown-link.ts";

const fixedLinks: LinkResolver = () => "ADDR";
const namedLinks: LinkResolver = (name) => `/n/${name}`;
const unresolvedLinks: LinkResolver = () => undefined;
const plain = { image: false, links: fixedLinks };

describe("renderMarkdownLink contract", () => {
  describe("url trimming", () => {
    test("trims spaces around the url before use", () => {
      expect(renderMarkdownLink("L", { url: "  https://a.com/x  ", ...plain })).toEqual(
        '<a href="https://a.com/x">L</a>',
      );
    });
  });

  describe("allowed schemes", () => {
    test("allows http://", () => {
      expect(renderMarkdownLink("L", { url: "http://a.com", ...plain })).toEqual(
        '<a href="http://a.com">L</a>',
      );
    });

    test("allows https://", () => {
      expect(renderMarkdownLink("L", { url: "https://a.com", ...plain })).toEqual(
        '<a href="https://a.com">L</a>',
      );
    });

    test("allows mailto:", () => {
      expect(renderMarkdownLink("L", { url: "mailto:a@b.com", ...plain })).toEqual(
        '<a href="mailto:a@b.com">L</a>',
      );
    });

    test("ignores the case of https:// when checking the scheme", () => {
      expect(renderMarkdownLink("L", { url: "HTTPS://A.com", ...plain })).toEqual(
        '<a href="HTTPS://A.com">L</a>',
      );
    });

    test("ignores the case of mailto: when checking the scheme", () => {
      expect(renderMarkdownLink("L", { url: "MailTo:a@b.com", ...plain })).toEqual(
        '<a href="MailTo:a@b.com">L</a>',
      );
    });

    test("allows a url with no scheme", () => {
      expect(renderMarkdownLink("L", { url: "docs/page", ...plain })).toEqual(
        '<a href="docs/page">L</a>',
      );
    });

    test("allows an empty url, which has no scheme", () => {
      expect(renderMarkdownLink("L", { url: "", ...plain })).toEqual('<a href="">L</a>');
    });

    test("allows a colon after the first slash, so the url has no scheme", () => {
      expect(renderMarkdownLink("L", { url: "docs/a:b", ...plain })).toEqual(
        '<a href="docs/a:b">L</a>',
      );
    });

    test("allows a colon after the first ?, so the url has no scheme", () => {
      expect(renderMarkdownLink("L", { url: "page?x=a:b", ...plain })).toEqual(
        '<a href="page?x=a:b">L</a>',
      );
    });

    test("allows a colon after the first #, so the url has no scheme", () => {
      expect(renderMarkdownLink("L", { url: "#sec:1", ...plain })).toEqual(
        '<a href="#sec:1">L</a>',
      );
    });
  });

  describe("not allowed urls give the label alone", () => {
    test("a colon before the first slash makes a scheme that is not allowed", () => {
      expect(renderMarkdownLink("L", { url: "a:b/c", ...plain })).toEqual("L");
    });

    test("javascript: is not allowed", () => {
      expect(renderMarkdownLink("L", { url: "javascript:alert(1)", ...plain })).toEqual("L");
    });

    test("ftp:// is not allowed", () => {
      expect(renderMarkdownLink("L", { url: "ftp://a.com", ...plain })).toEqual("L");
    });

    test("https:/ with one slash does not start with https:// and is not allowed", () => {
      expect(renderMarkdownLink("L", { url: "https:/a.com", ...plain })).toEqual("L");
    });

    test("a not allowed url gives the label alone for an image too", () => {
      expect(
        renderMarkdownLink("Pic", { url: "javascript:alert(1)", image: true, links: fixedLinks }),
      ).toEqual("Pic");
    });

    test("a not allowed url ending in .md gives the label alone, not a wikilink", () => {
      expect(renderMarkdownLink("L", { url: "javascript:x.md", ...plain })).toEqual("L");
    });
  });

  describe("relative .md links are wikilinks", () => {
    test("a relative url ending in .md links to its note, with the label as its text", () => {
      expect(renderMarkdownLink("Note", { url: "notes/Foo.md", ...plain })).toEqual(
        '<a class="internal-link" href="ADDR">Note</a>',
      );
    });

    test("the note name is parseLinkTarget(url): folder and .md dropped", () => {
      expect(
        renderMarkdownLink("Note", { url: "notes/Foo.md", image: false, links: namedLinks }),
      ).toEqual('<a class="internal-link" href="/n/Foo">Note</a>');
    });

    test("the .md suffix is matched case-insensitively", () => {
      expect(renderMarkdownLink("Note", { url: "Foo.MD", ...plain })).toEqual(
        '<a class="internal-link" href="ADDR">Note</a>',
      );
    });

    test("the .md check and the note name use the trimmed url", () => {
      expect(
        renderMarkdownLink("Note", { url: "  Foo.md  ", image: false, links: namedLinks }),
      ).toEqual('<a class="internal-link" href="/n/Foo">Note</a>');
    });

    test("a colon after the first slash does not stop a relative .md url from being a wikilink", () => {
      expect(
        renderMarkdownLink("Note", { url: "docs/a:b.md", image: false, links: namedLinks }),
      ).toEqual('<a class="internal-link" href="/n/a:b">Note</a>');
    });

    test("the label is kept as given, spaces included", () => {
      expect(renderMarkdownLink(" Note ", { url: "Foo.md", ...plain })).toEqual(
        '<a class="internal-link" href="ADDR"> Note </a>',
      );
    });

    test("an image with a relative .md url is a wikilink too, with no image or embed markup", () => {
      expect(renderMarkdownLink("Note", { url: "Foo.md", image: true, links: fixedLinks })).toEqual(
        '<a class="internal-link" href="ADDR">Note</a>',
      );
    });

    test("an unresolved image with a relative .md url has no href", () => {
      expect(
        renderMarkdownLink("Note", { url: "Foo.md", image: true, links: unresolvedLinks }),
      ).toEqual('<a class="internal-link is-unresolved">Note</a>');
    });

    test("an unresolved .md wikilink has no href", () => {
      expect(
        renderMarkdownLink("Note", { url: "Foo.md", image: false, links: unresolvedLinks }),
      ).toEqual('<a class="internal-link is-unresolved">Note</a>');
    });

    test("the resolved address is escaped as a wikilink href", () => {
      const links: LinkResolver = () => 'a&b"c';
      expect(renderMarkdownLink("Note", { url: "Foo.md", image: false, links })).toEqual(
        '<a class="internal-link" href="a&amp;b&quot;c">Note</a>',
      );
    });

    test("an absolute https url ending in .md is not a wikilink", () => {
      expect(renderMarkdownLink("L", { url: "https://a.com/x.md", ...plain })).toEqual(
        '<a href="https://a.com/x.md">L</a>',
      );
    });

    test("a .md url followed by a #heading links to that heading in the note", () => {
      expect(renderMarkdownLink("L", { url: "a.md#x", ...plain })).toEqual(
        '<a class="internal-link" href="ADDR#x">L</a>',
      );
    });
  });

  describe("other allowed links", () => {
    test('render as <a href="URL">label</a>', () => {
      expect(renderMarkdownLink("L", { url: "https://a.com/p", ...plain })).toEqual(
        '<a href="https://a.com/p">L</a>',
      );
    });

    test("the label is HTML already and is kept as given", () => {
      expect(renderMarkdownLink("<b>x</b> &amp;", { url: "https://a.com/", ...plain })).toEqual(
        '<a href="https://a.com/"><b>x</b> &amp;</a>',
      );
    });

    test("the url is escaped with escapeHtml in href", () => {
      expect(renderMarkdownLink("L", { url: "https://a.com/?a=1&b='2'", ...plain })).toEqual(
        '<a href="https://a.com/?a=1&amp;b=&#39;2&#39;">L</a>',
      );
    });
  });

  describe("images", () => {
    test('render as <img src="URL" alt="ALT"> with the label\'s tags removed', () => {
      expect(
        renderMarkdownLink("<em>Hi</em> there", {
          url: "https://a.com/p.png",
          image: true,
          links: fixedLinks,
        }),
      ).toEqual('<img src="https://a.com/p.png" alt="Hi there">');
    });

    test("the alt text keeps the label's escaping, with only its tags removed", () => {
      expect(
        renderMarkdownLink("<b>a&amp;b</b>", {
          url: "https://a.com/p.png",
          image: true,
          links: fixedLinks,
        }),
      ).toEqual('<img src="https://a.com/p.png" alt="a&amp;b">');
    });

    test("the src is escaped with escapeHtml", () => {
      expect(
        renderMarkdownLink("Pic", { url: 'https://a.com/x"y.png', image: true, links: fixedLinks }),
      ).toEqual('<img src="https://a.com/x&quot;y.png" alt="Pic">');
    });
  });
});
