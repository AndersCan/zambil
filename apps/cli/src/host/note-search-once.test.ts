import { describe, expect, test } from "vite-plus/test";
import { left, right } from "@zambil/core/either";
import type { Either } from "@zambil/core/either";
import type { NoteSearch } from "@zambil/embed/open-note-search";
import { noteSearchOnce } from "./note-search-once.ts";

const search: NoteSearch = {
  search: () => Promise.resolve(left("unused")),
  index: () => Promise.resolve(left("unused")),
};

function deferred<Value>() {
  let resolvePromise!: (value: Value) => void;
  let rejectPromise!: (error: unknown) => void;
  const promise = new Promise<Value>((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
  });
  return { promise, resolvePromise, rejectPromise };
}

describe("noteSearchOnce", () => {
  test("keeps a right result, so open runs once", async () => {
    let calls = 0;
    const once = noteSearchOnce(() => {
      calls += 1;
      return Promise.resolve(right(search));
    });
    const first = await once();
    const second = await once();
    expect({ calls, first, second }).toEqual({
      calls: 1,
      first: right(search),
      second: right(search),
    });
  });

  test("shares one pending promise between calls made while open is pending", async () => {
    let calls = 0;
    const gate = deferred<Either<string, NoteSearch>>();
    const once = noteSearchOnce(() => {
      calls += 1;
      return gate.promise;
    });
    const a = once();
    const b = once();
    expect(a).toBe(b);
    gate.resolvePromise(right(search));
    expect(await a).toEqual(right(search));
    expect(calls).toBe(1);
  });

  test("does not keep a left result, so the next call opens again", async () => {
    let calls = 0;
    const once = noteSearchOnce(() => {
      calls += 1;
      return Promise.resolve(calls === 1 ? left("no model") : right(search));
    });
    expect(await once()).toEqual(left("no model"));
    expect(await once()).toEqual(right(search));
    expect(await once()).toEqual(right(search));
    expect(calls).toBe(2);
  });

  test("does not keep a rejection, so the next call opens again", async () => {
    let calls = 0;
    const once = noteSearchOnce(() => {
      calls += 1;
      return calls === 1 ? Promise.reject(new Error("disk full")) : Promise.resolve(right(search));
    });
    await expect(once()).rejects.toThrow("disk full");
    expect(await once()).toEqual(right(search));
    expect(calls).toBe(2);
  });
});
