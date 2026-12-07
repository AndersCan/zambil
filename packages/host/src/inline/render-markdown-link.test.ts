import { describe, expect, test } from "vite-plus/test";
import type { LinkResolver } from "../blocks/block.ts";
import { renderMarkdownLink } from "./render-markdown-link.ts";

const fixedLinks: LinkResolver = () => "ADDR";
const namedLinks: LinkResolver = (name) => `/n/${name}`;
const unresolvedLinks: LinkResolver = () => undefined;
const knownLinks: LinkResolver = (name) =>
  name === "My Note" || name === "Note" ? `/n/${name}` : undefined;

describe("renderMarkdownLink", () => {
  test("renders an https link with its label", () => {
    expect(
      renderMarkdownLink("L", { url: "https://a.com", image: false, links: fixedLinks }),
    ).toEqual('<a href="https://a.com">L</a>');
  });

  test("renders an image with the label's tags removed from alt", () => {
    expect(
      renderMarkdownLink("<em>Hi</em> there", {
        url: "https://a.com/p.png",
        image: true,
        links: fixedLinks,
      }),
    ).toEqual('<img src="https://a.com/p.png" alt="Hi there">');
  });

  test("escapes the url in an image src", () => {
    expect(
      renderMarkdownLink("Pic", { url: 'https://a.com/x"y.png', image: true, links: fixedLinks }),
    ).toEqual('<img src="https://a.com/x&quot;y.png" alt="Pic">');
  });

  test("trims the url before the scheme check", () => {
    expect(
      renderMarkdownLink("L", { url: "  mailto:a@b.com ", image: false, links: fixedLinks }),
    ).toEqual('<a href="mailto:a@b.com">L</a>');
  });

  test("an empty url is a link with no scheme and an empty href", () => {
    expect(renderMarkdownLink("L", { url: "", image: false, links: fixedLinks })).toEqual(
      '<a href="">L</a>',
    );
  });

  test("a url with a scheme that is not allowed gives the label alone", () => {
    expect(
      renderMarkdownLink("L", { url: "data:text/html,x", image: false, links: fixedLinks }),
    ).toEqual("L");
  });

  test("a not allowed image url gives the label alone, with its tags kept", () => {
    expect(
      renderMarkdownLink("<b>Pic</b>", {
        url: "ftp://a.com/p.png",
        image: true,
        links: fixedLinks,
      }),
    ).toEqual("<b>Pic</b>");
  });

  test("a relative .md url becomes a note name from parseLinkTarget", () => {
    expect(
      renderMarkdownLink("Note", { url: "notes/Foo.md", image: false, links: namedLinks }),
    ).toEqual('<a class="internal-link" href="/n/Foo">Note</a>');
  });

  test("an unresolved note has no href", () => {
    expect(
      renderMarkdownLink("Note", { url: "Foo.md", image: false, links: unresolvedLinks }),
    ).toEqual('<a class="internal-link is-unresolved">Note</a>');
  });

  test("a resolved note address is escaped", () => {
    const links: LinkResolver = () => 'a&b"c';
    expect(renderMarkdownLink("Note", { url: "Foo.md", image: false, links })).toEqual(
      '<a class="internal-link" href="a&amp;b&quot;c">Note</a>',
    );
  });

  test("a note link ignores image, rendering as a link", () => {
    expect(renderMarkdownLink("Note", { url: "Foo.md", image: true, links: fixedLinks })).toEqual(
      '<a class="internal-link" href="ADDR">Note</a>',
    );
  });

  test("a note url with an uppercase .MD suffix is a note link", () => {
    expect(renderMarkdownLink("Note", { url: "Foo.MD", image: false, links: fixedLinks })).toEqual(
      '<a class="internal-link" href="ADDR">Note</a>',
    );
  });

  test("a note url with a fragment after .md links to the heading's slug", () => {
    expect(renderMarkdownLink("L", { url: "a.md#x", image: false, links: namedLinks })).toEqual(
      '<a class="internal-link" href="/n/a#x">L</a>',
    );
  });

  test("a note url with a percent-encoded path links to the decoded note name", () => {
    expect(
      renderMarkdownLink("x", { url: "My%20Note.md", image: false, links: knownLinks }),
    ).toEqual('<a class="internal-link" href="/n/My Note">x</a>');
  });

  test("a note url whose path does not decode keeps the path as written", () => {
    expect(renderMarkdownLink("x", { url: "100%.md", image: false, links: namedLinks })).toEqual(
      '<a class="internal-link" href="/n/100%">x</a>',
    );
  });

  test("a note url with a heading gives the note address with the heading's slug", () => {
    expect(
      renderMarkdownLink("x", { url: "Note.md#Intro", image: false, links: knownLinks }),
    ).toEqual('<a class="internal-link" href="/n/Note#intro">x</a>');
  });

  test("a note url with a percent-encoded heading links to the decoded heading's slug", () => {
    expect(
      renderMarkdownLink("x", {
        url: "My%20Note.md#Intro%20Part",
        image: false,
        links: knownLinks,
      }),
    ).toEqual('<a class="internal-link" href="/n/My Note#intro-part">x</a>');
  });

  test("an unresolved note with a heading keeps the is-unresolved form", () => {
    expect(
      renderMarkdownLink("x", { url: "Missing.md#Intro", image: false, links: unresolvedLinks }),
    ).toEqual('<a class="internal-link is-unresolved">x</a>');
  });

  test.each(["//evil.example/p.png", "\\\\evil.example", "/\\evil", "\\/evil"])(
    "a url starting with two slashes or backslashes (%s) gives the label alone",
    (url) => {
      expect(renderMarkdownLink("L", { url, image: false, links: fixedLinks })).toEqual("L");
      expect(renderMarkdownLink("L", { url, image: true, links: fixedLinks })).toEqual("L");
    },
  );

  test("a javascript: url with a quoted https string gives the label alone", () => {
    expect(
      renderMarkdownLink("label", {
        url: "javascript:alert('https://a')",
        image: false,
        links: fixedLinks,
      }),
    ).toEqual("label");
  });

  test("a note link keeps inline tags in its label", () => {
    expect(
      renderMarkdownLink("<em>x</em>", { url: "note.md", image: false, links: () => "/n" }),
    ).toEqual('<a class="internal-link" href="/n"><em>x</em></a>');
  });

  test("an absolute https url ending in .md is a plain link", () => {
    expect(
      renderMarkdownLink("L", { url: "https://a.com/x.md", image: false, links: fixedLinks }),
    ).toEqual('<a href="https://a.com/x.md">L</a>');
  });

  test("a javascript: url ending in .md gives the label alone, not a note link", () => {
    expect(
      renderMarkdownLink("L", { url: "javascript:x.md", image: false, links: fixedLinks }),
    ).toEqual("L");
  });

  test("a url a browser reads as a protocol-relative host with a tab inside is the label alone", () => {
    expect(
      renderMarkdownLink("click", { url: "/\t/evil.example", image: false, links: fixedLinks }),
    ).toEqual("click");
    expect(
      renderMarkdownLink("click", { url: "/\\\t/evil.example", image: false, links: fixedLinks }),
    ).toEqual("click");
  });

  test("a url starting with a control character before two slashes is the label alone", () => {
    expect(
      renderMarkdownLink("c", { url: "\u0001//evil.example", image: false, links: fixedLinks }),
    ).toEqual("c");
    expect(
      renderMarkdownLink("c", {
        url: " \u0000\u001f//evil.example",
        image: false,
        links: fixedLinks,
      }),
    ).toEqual("c");
  });
});
