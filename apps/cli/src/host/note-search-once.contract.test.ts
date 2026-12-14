import { describe, expect, test } from "vite-plus/test";
import { left, right } from "@zambil/core/either";
import type { Either } from "@zambil/core/either";
import type { NoteSearch } from "@zambil/embed/open-note-search";
import { noteSearchOnce } from "./note-search-once.ts";

function fakeSearch(): NoteSearch {
  return {
    search: () => Promise.resolve(left("x")),
    index: () => Promise.resolve(left("x")),
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

describe("noteSearchOnce (contract)", () => {
  test("the first call calls open once and returns its result", async () => {
    const search = fakeSearch();
    let calls = 0;
    const once = noteSearchOnce(() => {
      calls += 1;
      return Promise.resolve(right(search));
    });
    const result = await once();
    expect({ calls, result }).toStrictEqual({ calls: 1, result: right(search) });
  });

  test("calls made while the first is still pending share it and open runs once", async () => {
    const search = fakeSearch();
    const gate = deferred<Either<string, NoteSearch>>();
    let calls = 0;
    const once = noteSearchOnce(() => {
      calls += 1;
      return gate.promise;
    });
    const first = once();
    const second = once();
    const third = once();
    gate.resolve(right(search));
    const [a, b, c] = await Promise.all([first, second, third]);
    expect({ calls, a, b, c }).toStrictEqual({
      calls: 1,
      a: right(search),
      b: right(search),
      c: right(search),
    });
    expect(b).toBe(a);
    expect(c).toBe(a);
  });

  test("after a right result, every later call returns that same result without calling open", async () => {
    const search = fakeSearch();
    let calls = 0;
    const once = noteSearchOnce(() => {
      calls += 1;
      return Promise.resolve(right(search));
    });
    const first = await once();
    const later = await once();
    const latest = await once();
    expect(calls).toBe(1);
    expect(later).toBe(first);
    expect(latest).toBe(first);
  });

  test("after a left result, the next call calls open again", async () => {
    const search = fakeSearch();
    let calls = 0;
    const once = noteSearchOnce(() => {
      calls += 1;
      return Promise.resolve(calls === 1 ? left("model not downloaded") : right(search));
    });
    const failed = await once();
    const retried = await once();
    expect({ calls, failed, retried }).toStrictEqual({
      calls: 2,
      failed: left("model not downloaded"),
      retried: right(search),
    });
  });

  test("after open rejects, the call rejects and the next call calls open again", async () => {
    const search = fakeSearch();
    let calls = 0;
    const once = noteSearchOnce(() => {
      calls += 1;
      if (calls === 1) {
        return Promise.reject(new Error("boom"));
      }
      return Promise.resolve(right(search));
    });
    await expect(once()).rejects.toThrow("boom");
    const retried = await once();
    expect({ calls, retried }).toStrictEqual({ calls: 2, retried: right(search) });
  });
});
