import { describe, expect, it } from "vite-plus/test";
import { pageShell, reloadPolicy } from "./page-shell.ts";
import { runInNewContext } from "node:vm";

describe("pageShell reload branch", () => {
  it("writes the reload script as one exact inline script element when reload is true", () => {
    const html = pageShell("Notes", { body: "", sidebar: "", reload: true });
    expect(html).toMatch(
      /<\/script>\n<script>new EventSource\("\/events"\)\.onmessage = \(\) => \{ const url = new URL\(location\.href\); if \(url\.searchParams\.get\("saved"\) === "1" && performance\.now\(\) < 5000\) url\.searchParams\.set\("saved", "2"\); else \{ url\.searchParams\.delete\("saved"\); url\.searchParams\.delete\("hint"\); \} location\.replace\(url\); \};<\/script>\n<\/body>/,
    );
  });

  it("ends with the search key script directly before body close when reload is false", () => {
    const html = pageShell("Notes", { body: "<p>Static</p>", sidebar: "", reload: false });
    expect(html).toMatch(
      /<\/div><\/div>\n<script>\{ const box[^\n]*<\/script>\n<\/body>\n<\/html>$/,
    );
  });
});

describe("pageShell escaping", () => {
  it("escapes the title in both the title element and the h1", () => {
    const html = pageShell("A & <b>", { body: "", sidebar: "", reload: false });
    expect(html).toMatch(/<title>A &amp; &lt;b&gt;<\/title>/);
    expect(html).toMatch(/<h1>A &amp; &lt;b&gt;<\/h1>/);
  });

  it("escapes an existing entity in the title rather than reading it as markup", () => {
    const html = pageShell("&lt;x&gt;", { body: "", sidebar: "", reload: false });
    expect(html).toMatch(/<title>&amp;lt;x&amp;gt;<\/title>/);
  });

  it("escapes quotes in the title", () => {
    const html = pageShell(`"q" 'a'`, { body: "", sidebar: "", reload: false });
    expect(html).toMatch(/<title>&quot;q&quot; &#39;a&#39;<\/title>/);
  });

  it("inserts the body and sidebar verbatim, without escaping", () => {
    const html = pageShell("Notes", {
      body: "<b>x</b>",
      sidebar: "<i>y</i>",
      reload: false,
    });
    expect(html).toMatch(
      /<aside class="sidebar"><a class="brand" href="\/">zambil<\/a><a class="playground-link" href="\/playground">Playground<\/a><i>y<\/i><\/aside>/,
    );
    expect(html).toMatch(/<main><b>x<\/b><\/main>/);
  });

  it("accepts an empty title, leaving empty title and h1 elements", () => {
    const html = pageShell("", { body: "", sidebar: "", reload: false });
    expect(html).toMatch(/<title><\/title>/);
    expect(html).toMatch(/<h1><\/h1>/);
  });
});

describe("reloadPolicy exact value", () => {
  it("is the policy with the search key and reload script hashes", () => {
    expect(reloadPolicy()).toStrictEqual(
      "default-src 'none'; script-src 'self' 'sha256-" +
        "wBX8LU8rG5Cbhllo0PzyR5UDiVhcWbvWX/AlFuQZlq8=' 'sha256-" +
        "MSd9KdEOzHRqhocU6A27gdYlQtNV56DFAqBJhEX5PKs=" +
        "'; style-src 'unsafe-inline'; img-src 'self' https: data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    );
  });
});

describe("reload script notice rule", () => {
  /** A stand-in for the browser's EventSource: the script sets its `onmessage`. */
  interface StubSource {
    onmessage?: () => void;
  }

  /** When the reload event fires, measured from the page load. */
  interface RunReloadOptions {
    now: number;
  }

  /** Runs the page's reload script at `startUrl`, fires one change event, and returns the next address. */
  function runReload(startUrl: string, options: RunReloadOptions): string {
    const html = pageShell("Notes", { body: "", sidebar: "", reload: true });
    const match = /<script>(new EventSource[\s\S]*?)<\/script>/.exec(html);
    if (match?.[1] === undefined) throw new Error("no reload script");
    let current = startUrl;
    const sources: StubSource[] = [];
    function EventSource(this: StubSource): void {
      sources.push(this);
    }
    const location = {
      get href(): string {
        return current;
      },
      replace: (next: URL) => {
        current = next.toString();
      },
    };
    runInNewContext(match[1], {
      EventSource,
      URL,
      location,
      performance: { now: () => options.now },
    });
    sources[0]?.onmessage?.();
    return current;
  }

  it("turns saved=1 into saved=2 within 5 s of load", () => {
    expect(runReload("http://h/n.md?saved=1", { now: 2000 })).toBe("http://h/n.md?saved=2");
  });

  it("drops saved=2 on a later change", () => {
    expect(runReload("http://h/n.md?saved=2", { now: 2000 })).toBe("http://h/n.md");
  });

  it("drops saved=1 after 5 s", () => {
    expect(runReload("http://h/n.md?saved=1", { now: 6000 })).toBe("http://h/n.md");
  });
});

describe("search key script", () => {
  interface FakeKeyEvent {
    key: string;
    target: unknown;
    ctrlKey: boolean;
    metaKey: boolean;
    altKey: boolean;
    preventDefault: () => void;
    prevented: boolean;
  }

  type KeyListener = (event: FakeKeyEvent) => void;

  /** What the script reads from and calls on an element; `calls` records focus, select and blur. */
  interface FakeElement {
    tagName: string;
    isContentEditable: boolean;
    attributes: Map<string, string>;
    keyListeners: KeyListener[];
    calls: string[];
    setAttribute: (...entry: [string, string]) => void;
    removeAttribute: (name: string) => void;
    addEventListener: (...entry: [string, KeyListener]) => void;
    focus: () => void;
    select: () => void;
    blur: () => void;
  }

  const fakeElements = new WeakSet<object>();

  function fakeElement(tagName: string): FakeElement {
    const attributes = new Map([["hidden", ""]]);
    const keyListeners: KeyListener[] = [];
    const calls: string[] = [];
    const element: FakeElement = {
      tagName,
      isContentEditable: false,
      attributes,
      keyListeners,
      calls,
      setAttribute: (...entry) => {
        attributes.set(...entry);
      },
      removeAttribute: (name) => {
        attributes.delete(name);
      },
      addEventListener: (...entry) => {
        keyListeners.push(entry[1]);
      },
      focus: () => {
        calls.push("focus");
      },
      select: () => {
        calls.push("select");
      },
      blur: () => {
        calls.push("blur");
      },
    };
    fakeElements.add(element);
    return element;
  }

  function isFakeElement(value: unknown): value is FakeElement {
    return typeof value === "object" && value !== null && fakeElements.has(value);
  }

  /** `instanceof` checks for the script: any fake is an HTMLElement, and one tagged INPUT is an input. */
  const fakeDom = {
    HTMLElement: { [Symbol.hasInstance]: isFakeElement },
    HTMLInputElement: {
      [Symbol.hasInstance]: (value: unknown) => isFakeElement(value) && value.tagName === "INPUT",
    },
  };

  interface KeyEventOptions {
    target: unknown;
    ctrlKey?: boolean;
  }

  function keyEvent(key: string, options: KeyEventOptions): FakeKeyEvent {
    const event: FakeKeyEvent = {
      key,
      target: options.target,
      ctrlKey: options.ctrlKey ?? false,
      metaKey: false,
      altKey: false,
      prevented: false,
      preventDefault: () => {
        event.prevented = true;
      },
    };
    return event;
  }

  interface Page {
    box: FakeElement | undefined;
    hint: FakeElement;
    body: FakeElement;
    documentListeners: KeyListener[];
  }

  interface RunKeyScriptOptions {
    hasBox: boolean;
  }

  function runKeyScript(options: RunKeyScriptOptions): Page {
    const html = pageShell("Notes", { body: "", sidebar: "", reload: false });
    const match = /<script>(\{ const box[\s\S]*?)<\/script>/.exec(html);
    if (match?.[1] === undefined) throw new Error("no search key script");
    const page: Page = {
      box: options.hasBox ? fakeElement("INPUT") : undefined,
      hint: fakeElement("KBD"),
      body: fakeElement("BODY"),
      documentListeners: [],
    };
    const document = {
      getElementById: (id: string) => (id === "search-box" ? page.box : undefined),
      querySelector: (selector: string) => (selector === ".search-key" ? page.hint : undefined),
      addEventListener: (...entry: [string, KeyListener]) => {
        page.documentListeners.push(entry[1]);
      },
    };
    runInNewContext(match[1], { document, ...fakeDom });
    return page;
  }

  function press(page: Page, event: FakeKeyEvent): void {
    for (const listener of page.documentListeners) listener(event);
  }

  it("shows the / hint and names the shortcut on the box", () => {
    const page = runKeyScript({ hasBox: true });
    expect({
      hintHidden: page.hint.attributes.has("hidden"),
      shortcut: page.box?.attributes.get("aria-keyshortcuts"),
    }).toStrictEqual({ hintHidden: false, shortcut: "/" });
  });

  it("focuses the box and selects its text when / is pressed outside a text field", () => {
    const page = runKeyScript({ hasBox: true });
    const event = keyEvent("/", { target: page.body });
    press(page, event);
    expect({ prevented: event.prevented, calls: page.box?.calls }).toStrictEqual({
      prevented: true,
      calls: ["focus", "select"],
    });
  });

  it("leaves / alone in a text field, a text area, a select or editable content", () => {
    const page = runKeyScript({ hasBox: true });
    const editable = fakeElement("DIV");
    editable.isContentEditable = true;
    const targets = [
      fakeElement("INPUT"),
      fakeElement("TEXTAREA"),
      fakeElement("SELECT"),
      editable,
    ];
    const prevented: boolean[] = [];
    for (const target of targets) {
      const event = keyEvent("/", { target });
      press(page, event);
      prevented.push(event.prevented);
    }
    expect({ prevented, calls: page.box?.calls }).toStrictEqual({
      prevented: [false, false, false, false],
      calls: [],
    });
  });

  it("leaves other keys and / with a modifier alone", () => {
    const page = runKeyScript({ hasBox: true });
    press(page, keyEvent("a", { target: page.body }));
    press(page, keyEvent("/", { target: page.body, ctrlKey: true }));
    expect(page.box?.calls).toStrictEqual([]);
  });

  it("leaves the box on Escape", () => {
    const page = runKeyScript({ hasBox: true });
    for (const listener of page.box?.keyListeners ?? []) {
      listener(keyEvent("Escape", { target: page.box }));
      listener(keyEvent("x", { target: page.box }));
    }
    expect(page.box?.calls).toStrictEqual(["blur"]);
  });

  it("does nothing on a page without the box", () => {
    const page = runKeyScript({ hasBox: false });
    expect({
      listeners: page.documentListeners.length,
      hintHidden: page.hint.attributes.has("hidden"),
    }).toStrictEqual({ listeners: 0, hintHidden: true });
  });
});
