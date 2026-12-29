import { describe, expect, test } from "vite-plus/test";
import { renderInline } from "./render-inline.ts";

const unresolved = { links: () => undefined };
function resolvedTo(address: string) {
  return { links: () => address };
}

describe("renderInline", () => {
  describe("plain text", () => {
    test("returns an empty string for empty input", () => {
      expect(renderInline("", unresolved)).toEqual("");
    });

    test("escapes and emphasises runs", () => {
      expect(renderInline("a & **<b>**", unresolved)).toEqual("a &amp; <strong>&lt;b&gt;</strong>");
    });

    test("an emphasis pair does not cross a code span", () => {
      expect(renderInline("*a `b` c*", unresolved)).toEqual("*a <code>b</code> c*");
    });

    test("an unclosed backtick run keeps its whole length as text", () => {
      expect(renderInline("``a`", unresolved)).toEqual("``a`");
    });
  });

  describe("code", () => {
    test("a run of backticks closes only at an equal run", () => {
      expect(renderInline("``a`b`` c", unresolved)).toEqual("<code>a`b</code> c");
    });

    test("an empty code span is not closed by its own opener", () => {
      expect(renderInline("````", unresolved)).toEqual("````");
    });
  });

  describe("math", () => {
    test("a doubled dollar at the start is not math", () => {
      expect(renderInline("$$x$", unresolved)).toEqual("$$x$");
    });

    test("a doubled dollar at the end is not a closer", () => {
      expect(renderInline("$a$$", unresolved)).toEqual("$a$$");
    });

    test("the first valid closer ends the math", () => {
      expect(renderInline("$a$b$", unresolved)).toEqual('<span class="math">a</span>b$');
    });
  });

  describe("wikilinks and links", () => {
    test("an embed of a resolved note adds the embed class", () => {
      expect(renderInline("![[Note]]", resolvedTo("/n"))).toEqual(
        '<a class="internal-link internal-embed" href="/n">Note</a>',
      );
    });

    test("an unclosed wikilink opener is text inside a link label", () => {
      expect(renderInline("[[x [y](https://e.com)", unresolved)).toEqual(
        '<a href="https://e.com">[x [y</a>',
      );
    });

    test("a link label holding no closing bracket is not a link", () => {
      expect(renderInline("[a](b", unresolved)).toEqual("[a](b");
    });

    test("a closing bracket not followed by an opening paren is not a link", () => {
      expect(renderInline("[a] b)", unresolved)).toEqual("[a] b)");
    });

    test("a markdown link label to a note is escaped", () => {
      const links = resolvedTo("/n/my-note");
      expect(renderInline("[<img src=x onerror=1>](My%20Note.md)", links)).toEqual(
        '<a class="internal-link" href="/n/my-note">&lt;img src=x onerror=1&gt;</a>',
      );
    });

    test("an image with a disallowed url gives the alt text alone", () => {
      expect(renderInline("![pic](ftp://x)", unresolved)).toEqual("pic");
    });
  });

  describe("tags", () => {
    test("a tag after a newline is a tag", () => {
      expect(renderInline("a\n#tag", unresolved)).toEqual('a<br>\n<span class="tag">#tag</span>');
    });

    test("a tag may hold a slash and a hyphen", () => {
      expect(renderInline("#a/b-2", unresolved)).toEqual('<span class="tag">#a/b-2</span>');
    });

    test("a hash alone is not a tag", () => {
      expect(renderInline("a # b", unresolved)).toEqual("a # b");
    });

    test("a hash followed by a slash is a tag", () => {
      expect(renderInline("#/", unresolved)).toEqual('<span class="tag">#/</span>');
    });
  });

  describe("newlines", () => {
    test("each newline becomes a break and splits emphasis", () => {
      expect(renderInline("a\n\nb", unresolved)).toEqual("a<br>\n<br>\nb");
    });
  });

  describe("priority", () => {
    test("a tag inside a code span is code", () => {
      expect(renderInline("`#a`", unresolved)).toEqual("<code>#a</code>");
    });

    test("a link inside a math span is math", () => {
      expect(renderInline("$[a](b)$", unresolved)).toEqual('<span class="math">[a](b)</span>');
    });
  });

  describe("contract cases", () => {
    test("a dollar before a digit does not close math", () => {
      expect(renderInline("Costs $5-$10 per month", unresolved)).toEqual("Costs $5-$10 per month");
    });

    test("parenthesised dollar amounts are not math", () => {
      expect(renderInline("Pick ($5) or ($10)", unresolved)).toEqual("Pick ($5) or ($10)");
    });

    test("$x$ and $y$ still render two math spans", () => {
      expect(renderInline("$x$ and $y$", unresolved)).toEqual(
        '<span class="math">x</span> and <span class="math">y</span>',
      );
    });

    test("a tag after a newline is a tag", () => {
      expect(renderInline("first line\n#todo", unresolved)).toEqual(
        'first line<br>\n<span class="tag">#todo</span>',
      );
    });

    test("a tag inside a word is not a tag", () => {
      expect(renderInline("a#b", unresolved)).toEqual("a#b");
    });

    test("a link url may hold balanced parentheses", () => {
      expect(renderInline("[w](https://en.wikipedia.org/wiki/Foo_(bar))", unresolved)).toEqual(
        '<a href="https://en.wikipedia.org/wiki/Foo_(bar)">w</a>',
      );
    });

    test("an unbalanced link url is not a link", () => {
      expect(renderInline("[w](https://x.org/Foo_(bar)", unresolved)).toEqual(
        "[w](https://x.org/Foo_(bar)",
      );
    });
  });
});

describe("renderInline on adversarial input", () => {
  test("many dollar signs finish quickly and return the input text", () => {
    const input = "$1".repeat(25000);
    const started = performance.now();
    const output = renderInline(input, unresolved);
    expect(performance.now() - started).toBeLessThan(3000);
    expect(output).toStrictEqual(input);
  });

  test("many unclosed link openers finish quickly and return the input text", () => {
    const input = "[a](".repeat(12500);
    const started = performance.now();
    const output = renderInline(input, unresolved);
    expect(performance.now() - started).toBeLessThan(3000);
    expect(output).toStrictEqual(input);
  });

  test("many open brackets with no closing bracket finish quickly and return the input text", () => {
    const input = "[".repeat(400000);
    const started = performance.now();
    const output = renderInline(input, unresolved);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(output).toStrictEqual(input);
  });

  test("a dollar pair around a dollar sign renders the math span", () => {
    expect(renderInline("$1 and $x$", unresolved)).toStrictEqual(
      '<span class="math">1 and $x</span>',
    );
  });

  test("a link whose target has balanced parentheses, then a link missing its close", () => {
    expect(renderInline("[a](b(c)d) [e](f", unresolved)).toStrictEqual(
      '<a href="b(c)d">a</a> [e](f',
    );
  });

  test("a link opener with no close, then a complete link", () => {
    expect(renderInline("[a](b [c](d)", unresolved)).toStrictEqual('[a](b <a href="d">c</a>');
  });
});
