import { describe, expect, test } from "vite-plus/test";
import { renderTable, type TableBlock } from "./render-table.ts";
import { renderInline } from "../inline/render-inline.ts";

function links(): undefined {
  return undefined;
}

// Cell text goes through renderInline; plain-text output comes from that function, not from this file.
function inline(text: string): string {
  return renderInline(text, { links });
}

describe("renderTable", () => {
  test("header and body rows with no whitespace between tags, cells through renderInline", () => {
    const table: TableBlock = {
      kind: "table",
      header: ["Name", "Qty"],
      align: ["none", "none"],
      rows: [["apple", "3"]],
    };
    expect(renderTable(table, { links })).toStrictEqual(
      `<table><thead><tr><th>${inline("Name")}</th><th>${inline("Qty")}</th></tr></thead>` +
        `<tbody><tr><td>${inline("apple")}</td><td>${inline("3")}</td></tr></tbody></table>`,
    );
  });

  test("a backtick code span in a header or body cell renders as <code> via renderInline", () => {
    const table: TableBlock = {
      kind: "table",
      header: ["`h`"],
      align: ["none"],
      rows: [["`x`"]],
    };
    expect(renderTable(table, { links })).toStrictEqual(
      "<table><thead><tr><th><code>h</code></th></tr></thead>" +
        "<tbody><tr><td><code>x</code></td></tr></tbody></table>",
    );
  });

  test("a left-aligned column adds style to its th and td", () => {
    const table: TableBlock = {
      kind: "table",
      header: ["A"],
      align: ["left"],
      rows: [["x"]],
    };
    expect(renderTable(table, { links })).toStrictEqual(
      `<table><thead><tr><th style="text-align:left">${inline("A")}</th></tr></thead>` +
        `<tbody><tr><td style="text-align:left">${inline("x")}</td></tr></tbody></table>`,
    );
  });

  test("a center-aligned column adds text-align:center to its th and td", () => {
    const table: TableBlock = {
      kind: "table",
      header: ["A"],
      align: ["center"],
      rows: [["x"]],
    };
    expect(renderTable(table, { links })).toStrictEqual(
      `<table><thead><tr><th style="text-align:center">${inline("A")}</th></tr></thead>` +
        `<tbody><tr><td style="text-align:center">${inline("x")}</td></tr></tbody></table>`,
    );
  });

  test("a right-aligned column adds text-align:right to its th and td", () => {
    const table: TableBlock = {
      kind: "table",
      header: ["A"],
      align: ["right"],
      rows: [["x"]],
    };
    expect(renderTable(table, { links })).toStrictEqual(
      `<table><thead><tr><th style="text-align:right">${inline("A")}</th></tr></thead>` +
        `<tbody><tr><td style="text-align:right">${inline("x")}</td></tr></tbody></table>`,
    );
  });

  test("a column with align none gets no style while a styled column beside it does", () => {
    const table: TableBlock = {
      kind: "table",
      header: ["A", "B"],
      align: ["none", "right"],
      rows: [["x", "y"]],
    };
    expect(renderTable(table, { links })).toStrictEqual(
      `<table><thead><tr><th>${inline("A")}</th><th style="text-align:right">${inline("B")}</th></tr></thead>` +
        `<tbody><tr><td>${inline("x")}</td><td style="text-align:right">${inline("y")}</td></tr></tbody></table>`,
    );
  });

  test("an aligned column styles the cell in every body row", () => {
    const table: TableBlock = {
      kind: "table",
      header: ["A"],
      align: ["left"],
      rows: [["x"], ["y"]],
    };
    expect(renderTable(table, { links })).toStrictEqual(
      `<table><thead><tr><th style="text-align:left">${inline("A")}</th></tr></thead>` +
        `<tbody><tr><td style="text-align:left">${inline("x")}</td></tr>` +
        `<tr><td style="text-align:left">${inline("y")}</td></tr></tbody></table>`,
    );
  });

  test("a table with no rows still has an empty tbody", () => {
    const table: TableBlock = {
      kind: "table",
      header: ["A"],
      align: ["none"],
      rows: [],
    };
    expect(renderTable(table, { links })).toStrictEqual(
      `<table><thead><tr><th>${inline("A")}</th></tr></thead><tbody></tbody></table>`,
    );
  });

  test("a header-only table with an aligned column styles the th and keeps an empty tbody", () => {
    const table: TableBlock = {
      kind: "table",
      header: ["A"],
      align: ["right"],
      rows: [],
    };
    expect(renderTable(table, { links })).toStrictEqual(
      `<table><thead><tr><th style="text-align:right">${inline("A")}</th></tr></thead><tbody></tbody></table>`,
    );
  });
});
