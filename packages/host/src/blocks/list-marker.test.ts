import { describe, expect, test } from "vite-plus/test";
import { listMarkerOf } from "./list-marker.ts";

describe("listMarkerOf", () => {
  test("reads an ordered marker with a dot and a bullet marker", () => {
    expect(listMarkerOf("3. Pick the item")).toStrictEqual({
      indent: 0,
      ordered: true,
      number: 3,
      rest: "Pick the item",
    });
    expect(listMarkerOf("- Add to cart")).toStrictEqual({
      indent: 0,
      ordered: false,
      number: 1,
      rest: "Add to cart",
    });
  });

  test("a thematic break is not a marker", () => {
    expect(listMarkerOf("* * *")).toStrictEqual(undefined);
    expect(listMarkerOf("---")).toStrictEqual(undefined);
  });

  test("a single leading tab after the indent is counted as 4", () => {
    expect(listMarkerOf("\t- Ship order")).toStrictEqual({
      indent: 4,
      ordered: false,
      number: 1,
      rest: "Ship order",
    });
  });

  test("a marker with a leading zero and a tab separator", () => {
    expect(listMarkerOf("01)\tInvoice")).toStrictEqual({
      indent: 0,
      ordered: true,
      number: 1,
      rest: "Invoice",
    });
  });

  test("a digit run of ten is not a marker", () => {
    expect(listMarkerOf("1234567890) Pay")).toStrictEqual(undefined);
  });

  test("a bullet with no separator and a digit with a non-marker character are not markers", () => {
    expect(listMarkerOf("-Acme")).toStrictEqual(undefined);
    expect(listMarkerOf("2:00 Acme")).toStrictEqual(undefined);
  });

  test("a line with text before the marker is not a marker", () => {
    expect(listMarkerOf("Acme - shop")).toStrictEqual(undefined);
  });

  test("an empty or whitespace-only line is not a marker", () => {
    expect(listMarkerOf("")).toStrictEqual(undefined);
    expect(listMarkerOf("   \t")).toStrictEqual(undefined);
  });
});
