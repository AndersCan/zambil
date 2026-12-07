import { describe, expect, test } from "vite-plus/test";
import { renderInline } from "../inline/render-inline.ts";
import { renderTable } from "./render-table.ts";
import type { TableBlock } from "./render-table.ts";

function links(): undefined {
  return undefined;
}

describe("renderTable", () => {
  test("a header-only table with no rows has an empty tbody", () => {
    const table: TableBlock = {
      kind: "table",
      header: ["A", "B"],
      align: ["none", "none"],
      rows: [],
    };
    expect(renderTable(table, { links })).toStrictEqual(
      `<table><thead><tr><th>${renderInline("A", { links })}</th><th>${renderInline("B", { links })}</th></tr></thead><tbody></tbody></table>`,
    );
  });

  test("a column past the end of align gets no style", () => {
    const table: TableBlock = {
      kind: "table",
      header: ["A", "B"],
      align: ["right"],
      rows: [["x", "y"]],
    };
    expect(renderTable(table, { links })).toStrictEqual(
      `<table><thead><tr><th style="text-align:right">${renderInline("A", { links })}</th><th>${renderInline("B", { links })}</th></tr></thead>` +
        `<tbody><tr><td style="text-align:right">${renderInline("x", { links })}</td><td>${renderInline("y", { links })}</td></tr></tbody></table>`,
    );
  });

  test("a body row with more cells than the header keeps them, styled by column", () => {
    const table: TableBlock = {
      kind: "table",
      header: ["A"],
      align: ["center"],
      rows: [["x", "y"]],
    };
    expect(renderTable(table, { links })).toStrictEqual(
      `<table><thead><tr><th style="text-align:center">${renderInline("A", { links })}</th></tr></thead>` +
        `<tbody><tr><td style="text-align:center">${renderInline("x", { links })}</td><td>${renderInline("y", { links })}</td></tr></tbody></table>`,
    );
  });

  test("a cell with an empty string renders an empty cell", () => {
    const table: TableBlock = { kind: "table", header: ["A"], align: ["none"], rows: [[""]] };
    expect(renderTable(table, { links })).toStrictEqual(
      `<table><thead><tr><th>${renderInline("A", { links })}</th></tr></thead><tbody><tr><td></td></tr></tbody></table>`,
    );
  });

  test("a wikilink in a cell is resolved through the links option", () => {
    function resolve(name: string): string | undefined {
      return name === "Note" ? "note.html" : undefined;
    }
    const table: TableBlock = {
      kind: "table",
      header: ["A"],
      align: ["none"],
      rows: [["[[Note]]"]],
    };
    expect(renderTable(table, { links: resolve })).toStrictEqual(
      `<table><thead><tr><th>${renderInline("A", { links: resolve })}</th></tr></thead>` +
        `<tbody><tr><td>${renderInline("[[Note]]", { links: resolve })}</td></tr></tbody></table>`,
    );
  });
});
