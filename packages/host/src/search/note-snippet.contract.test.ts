import { describe, expect, test } from "vite-plus/test";
import { noteSnippet, snippetLead, snippetLength } from "./note-snippet.ts";

describe("noteSnippet contract", () => {
  test("returns undefined when no line holds a term", () => {
    const body = "Sprint review notes\nNothing about budgets here";
    expect(noteSnippet(body, { terms: ["migration"] })).toStrictEqual(undefined);
  });

  test("returns undefined when there are no terms", () => {
    const body = "Sprint review notes\nmigration plan";
    expect(noteSnippet(body, { terms: [] })).toStrictEqual(undefined);
  });

  test("returns undefined for an empty body", () => {
    expect(noteSnippet("", { terms: ["migration"] })).toStrictEqual(undefined);
  });

  test("an empty term is skipped, so it finds no line", () => {
    expect(noteSnippet("Sprint review notes", { terms: [""] })).toStrictEqual(undefined);
  });

  test("uses the first line that holds a term, even when later lines hold one too", () => {
    const body = "Kickoff agenda\nMigration plan draft\nmigration risks";
    expect(noteSnippet(body, { terms: ["migration"] })).toStrictEqual(
      "<mark>Migration</mark> plan draft",
    );
  });

  test("splits lines only at \\n and trims the carriage return from each line", () => {
    const body = "Weekly sync\r\nAction: migration owner\r\n";
    expect(noteSnippet(body, { terms: ["migration"] })).toStrictEqual(
      "Action: <mark>migration</mark> owner",
    );
  });

  test("trims each line before it is kept, so surrounding whitespace is not in the result", () => {
    const body = "   \t  Owner: Priya  ";
    expect(noteSnippet(body, { terms: ["owner"] })).toStrictEqual("<mark>Owner</mark>: Priya");
  });

  test("a term found only in leading whitespace is not a match, because the line is searched after trim", () => {
    expect(noteSnippet("   \nplan", { terms: [" "] })).toStrictEqual(undefined);
  });

  test("keeps a trimmed line of exactly snippetLength code units whole, with no ellipsis", () => {
    const line = "migration " + "plan ".repeat((snippetLength - 15) / 5) + "owner";
    expect(noteSnippet(line, { terms: ["migration"] })).toStrictEqual(
      "<mark>migration</mark> " + "plan ".repeat((snippetLength - 15) / 5) + "owner",
    );
  });

  test("measures the length after trim, so a line of snippetLength + 2 units with trailing spaces is kept whole", () => {
    const line = "migration " + "plan ".repeat((snippetLength - 15) / 5) + "owner  ";
    expect(noteSnippet(line, { terms: ["migration"] })).toStrictEqual(
      "<mark>migration</mark> " + "plan ".repeat((snippetLength - 15) / 5) + "owner",
    );
  });

  test("cuts a trimmed line of snippetLength + 1 code units, with … only after the text", () => {
    const line = "migration " + "plan ".repeat((snippetLength - 10) / 5) + "x";
    expect(noteSnippet(line, { terms: ["migration"] })).toStrictEqual(
      "<mark>migration</mark> " + "plan ".repeat((snippetLength - 10) / 5) + "…",
    );
  });

  test("starts a long cut snippetLead code units before the first match, with … on both sides", () => {
    const line = "plan ".repeat(40) + "migration" + " plan".repeat(40);
    expect(noteSnippet(line, { terms: ["migration"] })).toStrictEqual(
      "…" +
        "plan ".repeat(snippetLead / 5) +
        "<mark>migration</mark>" +
        " plan".repeat((snippetLength - snippetLead - 10) / 5) +
        " …",
    );
  });

  test("starts the cut at 0 when the first match is closer than snippetLead to the start, with no leading …", () => {
    const line = "migration" + " plan".repeat(60);
    expect(noteSnippet(line, { terms: ["migration"] })).toStrictEqual(
      "<mark>migration</mark>" + " plan".repeat((snippetLength - 10) / 5) + " …",
    );
  });

  test("starts the cut at 0 when the first match starts exactly snippetLead code units in, with no leading …", () => {
    const line = "plan ".repeat(snippetLead / 5) + "migration" + " plan".repeat(60);
    expect(noteSnippet(line, { terms: ["migration"] })).toStrictEqual(
      "plan ".repeat(snippetLead / 5) +
        "<mark>migration</mark>" +
        " plan".repeat((snippetLength - snippetLead - 10) / 5) +
        " …",
    );
  });

  test("when the window would end past the line, starts it at line.length - snippetLength, with no trailing …", () => {
    const line = "plan ".repeat(60) + "migration notes";
    expect(noteSnippet(line, { terms: ["migration"] })).toStrictEqual(
      "…" + "plan ".repeat((snippetLength - 15) / 5) + "<mark>migration</mark> notes",
    );
  });

  test("when the window ends exactly at the line end, keeps snippetLead before the match and adds no trailing …", () => {
    const line = "plan ".repeat(60) + "migration" + " notes".repeat(15) + "!";
    expect(noteSnippet(line, { terms: ["migration"] })).toStrictEqual(
      "…" + "plan ".repeat(snippetLead / 5) + "<mark>migration</mark>" + " notes".repeat(15) + "!",
    );
  });

  test("a window start that falls between the halves of a surrogate pair moves back one unit", () => {
    const line =
      "plan ".repeat(28) + "😀" + "plan ".repeat(11) + "ok. migration" + " plan".repeat(20);
    expect(noteSnippet(line, { terms: ["migration"] })).toStrictEqual(
      "…😀" + "plan ".repeat(11) + "ok. <mark>migration</mark>" + " plan".repeat(18) + " …",
    );
  });

  test("a window end that falls between the halves of a surrogate pair moves forward one unit", () => {
    const line = "migration" + " plan".repeat(30) + "😀" + " plan".repeat(5);
    expect(noteSnippet(line, { terms: ["migration"] })).toStrictEqual(
      "<mark>migration</mark>" + " plan".repeat(30) + "😀…",
    );
  });

  test("clips a match that crosses the window end to the window", () => {
    const line =
      "plan ".repeat(40) + "migration" + " plan".repeat(17) + " feedback" + " plan".repeat(10);
    expect(noteSnippet(line, { terms: ["migration", "feedback"] })).toStrictEqual(
      "…" +
        "plan ".repeat(snippetLead / 5) +
        "<mark>migration</mark>" +
        " plan".repeat(17) +
        " " +
        "<mark>feedb</mark>…",
    );
  });

  test("escapes each piece of text with escapeHtml", () => {
    const body = 'Use <b>migration</b> & "notes" it\'s';
    expect(noteSnippet(body, { terms: ["migration"] })).toStrictEqual(
      "Use &lt;b&gt;<mark>migration</mark>&lt;/b&gt; &amp; &quot;notes&quot; it&#39;s",
    );
  });

  test("escapes the matched text inside its mark", () => {
    const body = "Budget for R&D <next> review";
    expect(noteSnippet(body, { terms: ["R&D"] })).toStrictEqual(
      "Budget for <mark>R&amp;D</mark> &lt;next&gt; review",
    );
  });

  test("marks each match with <mark> and adds nothing else", () => {
    const body = "migration plan, then migration review";
    expect(noteSnippet(body, { terms: ["migration"] })).toStrictEqual(
      "<mark>migration</mark> plan, then <mark>migration</mark> review",
    );
  });

  test("covers two overlapping matches with one mark", () => {
    const body = "migration plan review";
    expect(noteSnippet(body, { terms: ["migration plan", "plan review"] })).toStrictEqual(
      "<mark>migration plan review</mark>",
    );
  });

  test("covers two touching matches with one mark", () => {
    expect(noteSnippet("abcd", { terms: ["ab", "cd"] })).toStrictEqual("<mark>abcd</mark>");
  });

  test("matches a term literally, so c++ does not match the text c+", () => {
    const body = "Compare c++ and c+ builds";
    expect(noteSnippet(body, { terms: ["c++"] })).toStrictEqual(
      "Compare <mark>c++</mark> and c+ builds",
    );
  });
});
