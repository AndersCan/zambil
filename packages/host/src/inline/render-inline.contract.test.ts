import { describe, expect, test } from "vite-plus/test";
import { renderInline } from "./render-inline.ts";

const unresolved = { links: () => undefined };
function resolvedTo(address: string) {
  return { links: () => address };
}

describe("renderInline contract", () => {
  describe("rule 1: code spans", () => {
    test("a single backtick run wraps escaped text in code", () => {
      expect(renderInline("`a<b`", unresolved)).toEqual("<code>a&lt;b</code>");
    });

    test("a double backtick run closes only at the next double run", () => {
      expect(renderInline("``a`b``", unresolved)).toEqual("<code>a`b</code>");
    });

    test("a run of a different length inside the code does not close it", () => {
      expect(renderInline("`a``b`", unresolved)).toEqual("<code>a``b</code>");
    });

    test("code text is not emphasised", () => {
      expect(renderInline("`*a*`", unresolved)).toEqual("<code>*a*</code>");
    });

    test("an unclosed backtick run is plain text", () => {
      expect(renderInline("`abc", unresolved)).toEqual("`abc");
    });
  });

  describe("rule 2: math", () => {
    test("$x$ becomes a math span", () => {
      expect(renderInline("$x$", unresolved)).toEqual('<span class="math">x</span>');
    });

    test("math content is escaped", () => {
      expect(renderInline("$a<b$", unresolved)).toEqual('<span class="math">a&lt;b</span>');
    });

    test("math content is not emphasised", () => {
      expect(renderInline("$*a*$", unresolved)).toEqual('<span class="math">*a*</span>');
    });

    test("content starting with a space is not math", () => {
      expect(renderInline("$ a$", unresolved)).toEqual("$ a$");
    });

    test("content ending with a space is not math", () => {
      expect(renderInline("$a $", unresolved)).toEqual("$a $");
    });

    test("empty content is not math", () => {
      expect(renderInline("$$", unresolved)).toEqual("$$");
    });

    test("an unclosed $ is plain text", () => {
      expect(renderInline("$x", unresolved)).toEqual("$x");
    });
  });

  describe("rule 3: wikilinks", () => {
    test("an unresolved [[Note]] has no href", () => {
      expect(renderInline("[[Note]]", unresolved)).toEqual(
        '<a class="internal-link is-unresolved">Note</a>',
      );
    });

    test("the text after the first | is the shown text", () => {
      expect(renderInline("[[Note|shown]]", unresolved)).toEqual(
        '<a class="internal-link is-unresolved">shown</a>',
      );
    });

    test("the shown text is trimmed", () => {
      expect(renderInline("[[Note| shown ]]", unresolved)).toEqual(
        '<a class="internal-link is-unresolved">shown</a>',
      );
    });

    test("with nothing after | the trimmed target is the text", () => {
      expect(renderInline("[[Note|]]", unresolved)).toEqual(
        '<a class="internal-link is-unresolved">Note</a>',
      );
    });

    test("only the first | splits target from text", () => {
      expect(renderInline("[[A|B|C]]", unresolved)).toEqual(
        '<a class="internal-link is-unresolved">B|C</a>',
      );
    });

    test("![[Note]] is an embed and adds internal-embed after internal-link", () => {
      expect(renderInline("![[Note]]", unresolved)).toEqual(
        '<a class="internal-link internal-embed is-unresolved">Note</a>',
      );
    });

    test("a resolved wikilink gets the resolver's address as href", () => {
      expect(renderInline("[[Note]]", resolvedTo("/x"))).toEqual(
        '<a class="internal-link" href="/x">Note</a>',
      );
    });

    test("wikilink text is escaped", () => {
      expect(renderInline("[[Note|a<b]]", unresolved)).toEqual(
        '<a class="internal-link is-unresolved">a&lt;b</a>',
      );
    });
  });

  describe("rule 4: markdown links and images", () => {
    test("an https link becomes an anchor", () => {
      expect(renderInline("[site](https://example.com/a)", unresolved)).toEqual(
        '<a href="https://example.com/a">site</a>',
      );
    });

    test("the url is escaped", () => {
      expect(renderInline("[q](https://e.com/?a=1&b=2)", unresolved)).toEqual(
        '<a href="https://e.com/?a=1&amp;b=2">q</a>',
      );
    });

    test("an http link is allowed", () => {
      expect(renderInline("[x](http://a.b)", unresolved)).toEqual('<a href="http://a.b">x</a>');
    });

    test("a mailto link is allowed", () => {
      expect(renderInline("[me](mailto:a@b.c)", unresolved)).toEqual(
        '<a href="mailto:a@b.c">me</a>',
      );
    });

    test("a relative url with no scheme is allowed", () => {
      expect(renderInline("[d](docs/a.pdf)", unresolved)).toEqual('<a href="docs/a.pdf">d</a>');
    });

    test("a colon after the first slash does not make a scheme", () => {
      expect(renderInline("[d](docs/a:b)", unresolved)).toEqual('<a href="docs/a:b">d</a>');
    });

    test("a disallowed scheme gives the label alone", () => {
      expect(renderInline("[x](javascript:alert)", unresolved)).toEqual("x");
    });

    test("the url is trimmed", () => {
      expect(renderInline("[x]( https://e.com )", unresolved)).toEqual(
        '<a href="https://e.com">x</a>',
      );
    });

    test("a relative .md link is a wikilink with the label as text", () => {
      expect(renderInline("[Label](note.md)", unresolved)).toEqual(
        '<a class="internal-link is-unresolved">Label</a>',
      );
    });

    test("the .md check ignores case", () => {
      expect(renderInline("[Label](Note.MD)", unresolved)).toEqual(
        '<a class="internal-link is-unresolved">Label</a>',
      );
    });

    test("a resolved .md link uses the resolver's address", () => {
      expect(renderInline("[Label](note.md)", resolvedTo("/x"))).toEqual(
        '<a class="internal-link" href="/x">Label</a>',
      );
    });

    test("an allowed image becomes an img with the label as alt", () => {
      expect(renderInline("![alt](https://e.com/i.png)", unresolved)).toEqual(
        '<img src="https://e.com/i.png" alt="alt">',
      );
    });

    test("image alt has its tags removed", () => {
      expect(renderInline("![**bold** pic](https://e.com/i.png)", unresolved)).toEqual(
        '<img src="https://e.com/i.png" alt="bold pic">',
      );
    });

    test("a disallowed image url gives the label alone", () => {
      expect(renderInline("![pic](ftp://x)", unresolved)).toEqual("pic");
    });

    test("a disallowed link gives the emphasised label alone", () => {
      expect(renderInline("[**hi**](javascript:x)", unresolved)).toEqual("<strong>hi</strong>");
    });

    test("a link label is escaped and emphasised", () => {
      expect(renderInline("[a *b*](https://e.com)", unresolved)).toEqual(
        '<a href="https://e.com">a <em>b</em></a>',
      );
    });
  });

  describe("rule 5: tags", () => {
    test("#name at the start becomes a tag span", () => {
      expect(renderInline("#tag", unresolved)).toEqual('<span class="tag">#tag</span>');
    });

    test("#name after a space becomes a tag span", () => {
      expect(renderInline("a #tag", unresolved)).toEqual('a <span class="tag">#tag</span>');
    });

    test("# not at the start or after a space is not a tag", () => {
      expect(renderInline("x#tag", unresolved)).toEqual("x#tag");
    });

    test("all digits is not a tag", () => {
      expect(renderInline("#123", unresolved)).toEqual("#123");
    });

    test("digits with one letter is a tag", () => {
      expect(renderInline("#1a", unresolved)).toEqual('<span class="tag">#1a</span>');
    });

    test("letters, digits, _, - and / are all tag characters", () => {
      expect(renderInline("#a/b-c_d", unresolved)).toEqual('<span class="tag">#a/b-c_d</span>');
    });

    test("a tag ends at the first other character", () => {
      expect(renderInline("#tag.", unresolved)).toEqual('<span class="tag">#tag</span>.');
    });

    test("# followed by a space is not a tag", () => {
      expect(renderInline("# a", unresolved)).toEqual("# a");
    });

    test("a second # right after a # is not a tag", () => {
      expect(renderInline("##a", unresolved)).toEqual("##a");
    });
  });

  describe("rule 6: newlines", () => {
    test("a newline becomes <br> and a newline", () => {
      expect(renderInline("a\nb", unresolved)).toEqual("a<br>\nb");
    });

    test("text runs on each side of a newline are emphasised separately", () => {
      expect(renderInline("**a\nb**", unresolved)).toEqual("**a<br>\nb**");
    });
  });

  describe("runs, priority and unclosed constructs", () => {
    test("plain text runs are emphasised", () => {
      expect(renderInline("**bold**", unresolved)).toEqual("<strong>bold</strong>");
    });

    test("plain text runs are escaped", () => {
      expect(renderInline("a & <b>", unresolved)).toEqual("a &amp; &lt;b&gt;");
    });

    test("emphasis does not cross a code span", () => {
      expect(renderInline("*a `b` c*", unresolved)).toEqual("*a <code>b</code> c*");
    });

    test("a code span beats a wikilink at the same position", () => {
      expect(renderInline("`[[x]]`", unresolved)).toEqual("<code>[[x]]</code>");
    });

    test("math beats a wikilink at the same position", () => {
      expect(renderInline("$[[x]]$", unresolved)).toEqual('<span class="math">[[x]]</span>');
    });

    test("an unclosed wikilink is plain text", () => {
      expect(renderInline("[[x", unresolved)).toEqual("[[x");
    });

    test("an unclosed markdown link is plain text", () => {
      expect(renderInline("[a](b", unresolved)).toEqual("[a](b");
    });
  });
});
