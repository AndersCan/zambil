import { describe, expect, test } from "vite-plus/test";
import { loadRepo } from "../repo/load-repo.ts";
import { rewriteLinks } from "./rewrite-links.ts";
import { writeTestRepo } from "../repo/write-test-repo.ts";

const renamed = { from: "Deploy Notes", to: "Release Notes" };

describe("rewriteLinks: splicing", () => {
  test("a text with no links is returned as the same value", () => {
    const text = "Plain text only.";
    expect(rewriteLinks(text, renamed)).toBe(text);
  });

  test("an empty text stays empty", () => {
    expect(rewriteLinks("", renamed)).toEqual("");
  });

  test("a rewritten link does not shift the links before it", () => {
    const text = "[[Other]] [[Deploy Notes]] [[Deploy Notes#a]] end";
    expect(rewriteLinks(text, renamed)).toEqual(
      "[[Other]] [[Release Notes]] [[Release Notes#a]] end",
    );
  });

  test("a link with a longer name than the new one is rewritten without losing text after it", () => {
    const text = "[[Deploy Notes]]!";
    expect(rewriteLinks(text, { from: "Deploy Notes", to: "X" })).toEqual("[[X]]!");
  });
});

describe("rewriteLinks: the name as written", () => {
  test("a .md ending in any case is removed from the name and kept after it", () => {
    expect(rewriteLinks("[[ops/Deploy Notes.Md#Steps]]", renamed)).toEqual(
      "[[ops/Release Notes.Md#Steps]]",
    );
  });

  test("spaces inside an embed are kept on both sides of the name", () => {
    expect(rewriteLinks("![[  Deploy Notes  |x]]", renamed)).toEqual("![[  Release Notes  |x]]");
  });

  test("a display text after an escaped pipe is kept", () => {
    expect(rewriteLinks("[[Deploy Notes\\|a|b]]", renamed)).toEqual("[[Release Notes\\|a|b]]");
  });

  test("a link whose name is only the old name plus a heading keeps the heading", () => {
    expect(rewriteLinks("[[Deploy Notes#Steps#Build]]", renamed)).toEqual(
      "[[Release Notes#Steps#Build]]",
    );
  });
});

describe("rewriteLinks: matching", () => {
  test("a link to the new name is not changed", () => {
    expect(rewriteLinks("[[Release Notes]]", renamed)).toEqual("[[Release Notes]]");
  });

  test("a link to the old name with a block reference and display text keeps both", () => {
    expect(rewriteLinks("[[Deploy Notes#^id|here]]", renamed)).toEqual(
      "[[Release Notes#^id|here]]",
    );
  });

  test("a link to a note that shares only a prefix of the name is not changed", () => {
    expect(rewriteLinks("[[Deploy]]", renamed)).toEqual("[[Deploy]]");
  });
});

const markdownFiles = {
  "notes/old.md": "Old.\n",
  "notes/sub/old2.md": "Old two.\n",
  "notes/other.md": "Other.\n",
  "notes/ref.md": "Ref.\n",
};

interface RewriteMarkdownOptions {
  to?: string;
}

async function rewriteMarkdown(
  text: string,
  options: RewriteMarkdownOptions = {},
): Promise<string> {
  const loaded = loadRepo(await writeTestRepo(markdownFiles));
  if (!loaded.ok) throw new Error(loaded.error.message);
  const repo = loaded.value;
  const newName = options.to ?? "new";
  return rewriteLinks(text, {
    from: "old",
    to: newName,
    markdown: { notePath: "notes/ref.md", repo },
  });
}

describe("rewriteLinks: Markdown links", () => {
  test("a Markdown link to the note gets the new file name", async () => {
    expect(await rewriteMarkdown("[md](old.md)")).toBe("[md](new.md)");
  });

  test("a Markdown embed to the note gets the new file name", async () => {
    expect(await rewriteMarkdown("![e](old.md)")).toBe("![e](new.md)");
  });

  test("a heading after the file name is kept", async () => {
    expect(await rewriteMarkdown("[md](old.md#Steps)")).toBe("[md](new.md#Steps)");
  });

  test("an angle-bracket destination keeps its brackets", async () => {
    expect(await rewriteMarkdown("[md](<old.md>)")).toBe("[md](<new.md>)");
  });

  test("a relative folder prefix is kept", async () => {
    expect(await rewriteMarkdown("[md](./old.md)")).toBe("[md](./new.md)");
  });

  test("a title after the destination is kept", async () => {
    expect(await rewriteMarkdown('[md](old.md "Title")')).toBe('[md](new.md "Title")');
  });

  test("a new name with a space is percent-encoded in a bare destination", async () => {
    expect(await rewriteMarkdown("[md](old.md)", { to: "My plan" })).toBe("[md](My%20plan.md)");
  });

  test("a new name with parentheses is percent-encoded, so they do not end a bare destination", async () => {
    expect(await rewriteMarkdown("[md](old.md)", { to: "Plan (v2)" })).toBe(
      "[md](Plan%20%28v2%29.md)",
    );
  });

  test("a new name with a space is written as is in an angle-bracket destination", async () => {
    expect(await rewriteMarkdown("[md](<old.md>)", { to: "My plan" })).toBe("[md](<My plan.md>)");
  });

  test("a Markdown link to another note is not changed", async () => {
    expect(await rewriteMarkdown("[md](other.md)")).toBe("[md](other.md)");
  });

  test("a Markdown link to a note in a folder with another name is not changed", async () => {
    expect(await rewriteMarkdown("[md](sub/old2.md)")).toBe("[md](sub/old2.md)");
  });

  test("a URL with a scheme is not changed", async () => {
    expect(await rewriteMarkdown("[u](https://example.com/old.md)")).toBe(
      "[u](https://example.com/old.md)",
    );
  });

  test("a Markdown link in inline code is not changed", async () => {
    expect(await rewriteMarkdown("`[md](old.md)`")).toBe("`[md](old.md)`");
  });

  test("a wikilink is still rewritten when the markdown option is given", async () => {
    expect(await rewriteMarkdown("[[old]] and [md](old.md)")).toBe("[[new]] and [md](new.md)");
  });
});

describe("rewriteLinks: escaped hash in a Markdown link", () => {
  test("a rename of a note whose name has an escaped # keeps the escape and renames the file", async () => {
    const loaded = loadRepo(
      await writeTestRepo({ "Sub/x#y.md": "Hash.\n", "Sub/host.md": "Host.\n" }),
    );
    if (!loaded.ok) throw new Error(loaded.error.message);
    const text = String.raw`See [a](<Sub/x\#y.md>).` + "\n";
    const result = rewriteLinks(text, {
      from: "x#y",
      to: "new",
      markdown: { notePath: "Sub/host.md", repo: loaded.value },
    });
    expect(result).toBe("See [a](<Sub/new.md>).\n");
  });
});
