import { describe, expect, test } from "vite-plus/test";
import { rewriteLinks } from "./rewrite-links.ts";

const renamed = { from: "Deploy Notes", to: "Release Notes" };

describe("rewriteLinks: which links change", () => {
  test("a bare link to the note gets the new name", () => {
    const text = "Run the checks first, then follow [[Deploy Notes]].\n";
    expect(rewriteLinks(text, renamed)).toEqual(
      "Run the checks first, then follow [[Release Notes]].\n",
    );
  });

  test("an embed of the note gets the new name too", () => {
    const text = "Pasted from the runbook:\n\n![[Deploy Notes]]\n";
    expect(rewriteLinks(text, renamed)).toEqual("Pasted from the runbook:\n\n![[Release Notes]]\n");
  });

  test("the match ignores case, so any spelling of the name is a link to the note", () => {
    const text = "See [[deploy notes]] and [[DEPLOY NOTES]].";
    expect(rewriteLinks(text, renamed)).toEqual("See [[Release Notes]] and [[Release Notes]].");
  });

  test("the match folds Unicode the way the name index does, so decomposed accents match", () => {
    const text = "Setup is in [[Café Setup]].";
    expect(rewriteLinks(text, { from: "Café Setup", to: "Coffee Setup" })).toEqual(
      "Setup is in [[Coffee Setup]].",
    );
  });

  test("a link with an empty name is never a link to the note", () => {
    const text = "Jump to [[#Deploy Notes]] below.";
    expect(rewriteLinks(text, renamed)).toEqual("Jump to [[#Deploy Notes]] below.");
  });

  test("a link by an alias of the note is not rewritten, while a link by the name is", () => {
    const text = "Old title: [[Deploy Runbook]], current: [[Deploy Notes]].";
    expect(rewriteLinks(text, renamed)).toEqual(
      "Old title: [[Deploy Runbook]], current: [[Release Notes]].",
    );
  });

  test("a Markdown link to the note's file is not a link here and is kept", () => {
    const text = "See [the deploy notes](Deploy%20Notes.md) for details.";
    expect(rewriteLinks(text, renamed)).toEqual(
      "See [the deploy notes](Deploy%20Notes.md) for details.",
    );
  });

  test("a link to a note whose name only starts with the note's name is kept", () => {
    const text = "Older copies: [[Deploy Notes Archive]] and [[Deploy Notes 2]].";
    expect(rewriteLinks(text, renamed)).toEqual(
      "Older copies: [[Deploy Notes Archive]] and [[Deploy Notes 2]].",
    );
  });
});

describe("rewriteLinks: only the name as written changes", () => {
  test("the folder, heading and display text of a link are kept", () => {
    const text = "Next, follow [[ops/Deploy Notes.md#Steps|the steps]].";
    expect(rewriteLinks(text, renamed)).toEqual(
      "Next, follow [[ops/Release Notes.md#Steps|the steps]].",
    );
  });

  test("slashes after the # of a heading path are kept, since they are not in the name", () => {
    const text = "Restore with [[Deploy Notes#Rollback/Restore]].";
    expect(rewriteLinks(text, renamed)).toEqual("Restore with [[Release Notes#Rollback/Restore]].");
  });

  test("the spaces around the name of an embed are kept", () => {
    const text = "![[ Deploy Notes ]]";
    expect(rewriteLinks(text, renamed)).toEqual("![[ Release Notes ]]");
  });

  test("a .md ending is kept as written in any case", () => {
    const text = "Copy from [[Deploy Notes.MD]].";
    expect(rewriteLinks(text, renamed)).toEqual("Copy from [[Release Notes.MD]].");
  });

  test("an escaped pipe in a table cell ends the name and is kept", () => {
    const text = "| Runbook |\n| --- |\n| [[Deploy Notes\\|the runbook]] |";
    expect(rewriteLinks(text, renamed)).toEqual(
      "| Runbook |\n| --- |\n| [[Release Notes\\|the runbook]] |",
    );
  });

  test("the display text is kept even when it is the old name", () => {
    const text = "Open [[Deploy Notes|Deploy Notes]] now.";
    expect(rewriteLinks(text, renamed)).toEqual("Open [[Release Notes|Deploy Notes]] now.");
  });

  test("the block reference after # is kept", () => {
    const text = "The rollback line is at [[Deploy Notes#^rollback-step]].";
    expect(rewriteLinks(text, renamed)).toEqual(
      "The rollback line is at [[Release Notes#^rollback-step]].",
    );
  });

  test("only the part after the last slash of the folder path is the name", () => {
    const text = "Filed under [[ops/Deploy Notes]].";
    expect(rewriteLinks(text, renamed)).toEqual("Filed under [[ops/Release Notes]].");
  });
});

describe("rewriteLinks: what is left alone", () => {
  test("links inside a fenced code block are kept, and links outside it are rewritten", () => {
    const text = "Deploy with:\n\n```\n[[Deploy Notes]]\n```\n\nThen read [[Deploy Notes]].\n";
    expect(rewriteLinks(text, renamed)).toEqual(
      "Deploy with:\n\n```\n[[Deploy Notes]]\n```\n\nThen read [[Release Notes]].\n",
    );
  });

  test("a link inside an inline code span is kept, and a link beside it is rewritten", () => {
    const text = "Type `[[Deploy Notes]]` to link, or [[Deploy Notes]] directly.";
    expect(rewriteLinks(text, renamed)).toEqual(
      "Type `[[Deploy Notes]]` to link, or [[Release Notes]] directly.",
    );
  });

  test("a link inside a %% comment is rewritten, as the link finder counts it", () => {
    const text = "Draft: %%[[Deploy Notes]]%% done";
    expect(rewriteLinks(text, renamed)).toEqual("Draft: %%[[Release Notes]]%% done");
  });

  test("a link inside an indented code block is rewritten, as the link finder counts it", () => {
    const text = "Example:\n\n    [[Deploy Notes]]\n";
    expect(rewriteLinks(text, renamed)).toEqual("Example:\n\n    [[Release Notes]]\n");
  });

  test("a link broken across two lines is not a link, so it is kept", () => {
    const text = "Read [[Deploy\nNotes]] first.";
    expect(rewriteLinks(text, renamed)).toEqual("Read [[Deploy\nNotes]] first.");
  });

  test("a text with no link comes back unchanged", () => {
    const text =
      "# Deploy Notes\n\nNo wikilinks in this note, only plain text about the deploy notes.\n";
    expect(rewriteLinks(text, renamed)).toEqual(text);
  });
});

describe("rewriteLinks: frontmatter and line ends", () => {
  test("a when-expired link in frontmatter is rewritten", () => {
    const text =
      '---\ntitle: Deploy\nwhen-expired: "[[Deploy Notes]]"\n---\n\nBody with [[Deploy Notes]].\n';
    expect(rewriteLinks(text, renamed)).toEqual(
      '---\ntitle: Deploy\nwhen-expired: "[[Release Notes]]"\n---\n\nBody with [[Release Notes]].\n',
    );
  });

  test("a link in any frontmatter line is rewritten, not only one in when-expired", () => {
    const text = '---\nrelated: "[[Deploy Notes]]"\n---\nBody\n';
    expect(rewriteLinks(text, renamed)).toEqual('---\nrelated: "[[Release Notes]]"\n---\nBody\n');
  });

  test("a leading byte order mark stays before the frontmatter", () => {
    const text = '﻿---\nwhen-expired: "[[Deploy Notes]]"\n---\n\nBody.\n';
    expect(rewriteLinks(text, renamed)).toEqual(
      '﻿---\nwhen-expired: "[[Release Notes]]"\n---\n\nBody.\n',
    );
  });

  test("CRLF line ends are kept in the frontmatter and the body", () => {
    const text =
      '---\r\nwhen-expired: "[[Deploy Notes]]"\r\n---\r\n\r\nRead [[Deploy Notes]] first.\r\nThen [[Deploy Notes#Steps]].\r\n';
    expect(rewriteLinks(text, renamed)).toEqual(
      '---\r\nwhen-expired: "[[Release Notes]]"\r\n---\r\n\r\nRead [[Release Notes]] first.\r\nThen [[Release Notes#Steps]].\r\n',
    );
  });

  test("every link to the note is rewritten in the order they appear, and other links are kept", () => {
    const text =
      "Start at [[Deploy Notes]], then ![[ops/deploy notes.md|copy]], then [[Other Note]].";
    expect(rewriteLinks(text, renamed)).toEqual(
      "Start at [[Release Notes]], then ![[ops/Release Notes.md|copy]], then [[Other Note]].",
    );
  });
});
