import { describe, expect, it } from "vite-plus/test";
import { pageShell, reloadPolicy } from "./page-shell.ts";
import { runInNewContext } from "node:vm";

describe("pageShell reload branch", () => {
  it("writes the reload script as one exact inline script element when reload is true", () => {
    const html = pageShell("Notes", { body: "", sidebar: "", reload: true });
    expect(html).toMatch(
      /<\/script>\n<script>new EventSource\("\/events"\)\.onmessage = \(\) => \{ const url = new URL\(location\.href\); if \(url\.searchParams\.get\("saved"\) === "1" && performance\.now\(\) < 5000\) url\.searchParams\.set\("saved", "2"\); else url\.searchParams\.delete\("saved"\); location\.replace\(url\); \};<\/script>\n<script>let usedToastTimer;[^\n]*<\/script>\n<\/body>/,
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
      /<aside class="sidebar"><a class="brand" href="\/">zambil<\/a><a class="playground-link" href="\/playground">Playground<\/a><a class="stats-link" href="\/stats">Stats<\/a><i>y<\/i><\/aside>/,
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
  it("is the policy with the search key, reload and used script hashes", () => {
    expect(reloadPolicy()).toStrictEqual(
      "default-src 'none'; script-src 'self' 'sha256-" +
        "wBX8LU8rG5Cbhllo0PzyR5UDiVhcWbvWX/AlFuQZlq8=' 'sha256-" +
        "GJ+2R/ILwHjPMpCA6Oe9H8QDl2M/rAhic+dCZAUKnsg=' 'sha256-" +
        "k9kUUtVz9268BF5i8uFK3U9zed+ygPWZmHzyeK1KTms=" +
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

describe("used script", () => {
  interface UsedEvent {
    data: string;
  }

  type UsedHandler = (event: UsedEvent) => void;

  interface ClassList {
    add: (name: string) => void;
    remove: (name: string) => void;
  }

  function classListOver(names: Set<string>): ClassList {
    return {
      add: (name) => {
        names.add(name);
      },
      remove: (name) => {
        names.delete(name);
      },
    };
  }

  interface StandInLink {
    href: string;
    offsetWidth: number;
    classes: Set<string>;
    classList: ClassList;
    getAttribute: (name: string) => string | undefined;
  }

  function standInLink(href: string): StandInLink {
    const classes = new Set<string>();
    return {
      href,
      offsetWidth: 0,
      classes,
      classList: classListOver(classes),
      getAttribute: (name) => (name === "href" ? href : undefined),
    };
  }

  interface StandInElement {
    id: string;
    className: string;
    textContent: string;
    classes: Set<string>;
    classList: ClassList;
    setAttribute: (name: string, value: string) => void;
  }

  function standInElement(): StandInElement {
    const classes = new Set<string>();
    return {
      id: "",
      className: "",
      textContent: "",
      classes,
      classList: classListOver(classes),
      setAttribute: () => {},
    };
  }

  interface RecordedTimer {
    callback: () => void;
    delay: number;
  }

  interface UsedPage {
    created: StandInElement[];
    appended: StandInElement[];
    timers: RecordedTimer[];
    deliver: (payload: string) => void;
  }

  function runUsedScript(links: StandInLink[]): UsedPage {
    const html = pageShell("Notes", { body: "", sidebar: "", reload: true });
    const match = /<script>(let usedToastTimer;[\s\S]*?)<\/script>/.exec(html);
    if (match?.[1] === undefined) throw new Error("no used script");
    const created: StandInElement[] = [];
    const appended: StandInElement[] = [];
    const timers: RecordedTimer[] = [];
    let usedHandler: UsedHandler | undefined;
    let toast: StandInElement | undefined;
    // The DOM answers the script's `=== null` check for a missing id, so this stand-in must too.
    const absentToast: unknown = JSON.parse("null");
    function StandInEventSource(): {
      addEventListener: (type: string, handler: UsedHandler) => void;
    } {
      return {
        addEventListener: (...entry) => {
          const [type, handler] = entry;
          if (type === "used") usedHandler = handler;
        },
      };
    }
    const document = {
      querySelectorAll: (selector: string) => (selector === "a[href]" ? links : []),
      getElementById: (id: string) =>
        id === "used-toast" && toast !== undefined ? toast : absentToast,
      createElement: () => {
        toast = standInElement();
        created.push(toast);
        return toast;
      },
      body: {
        append: (element: StandInElement) => {
          appended.push(element);
        },
      },
    };
    function standInSetTimeout(...entry: [() => void, number]): number {
      timers.push({ callback: entry[0], delay: entry[1] });
      return timers.length;
    }
    function standInClearTimeout(): void {}
    new Function("EventSource", "document", "setTimeout", "clearTimeout", match[1])(
      StandInEventSource,
      document,
      standInSetTimeout,
      standInClearTimeout,
    );
    return {
      created,
      appended,
      timers,
      deliver: (payload) => {
        if (usedHandler === undefined) throw new Error("no used handler");
        usedHandler({ data: payload });
      },
    };
  }

  it("flashes every link to the event's href and no other link", () => {
    const first = standInLink("/n/a.md");
    const second = standInLink("/n/a.md");
    const other = standInLink("/n/b.md");
    const page = runUsedScript([first, second, other]);
    page.deliver(JSON.stringify({ name: "deploy", href: "/n/a.md", reason: "load" }));
    expect({
      first: [...first.classes],
      second: [...second.classes],
      other: [...other.classes],
    }).toStrictEqual({ first: ["used-flash"], second: ["used-flash"], other: [] });
  });

  it("puts the name and reason in a toast as plain text", () => {
    const page = runUsedScript([]);
    page.deliver(JSON.stringify({ name: "deploy <b>", href: "/n/a.md", reason: "load" }));
    expect({
      appended: page.appended.length,
      textContent: page.created[0]?.textContent,
    }).toStrictEqual({ appended: 1, textContent: "deploy <b> reached the agent: load" });
  });

  it("reuses the same toast for a second event", () => {
    const page = runUsedScript([]);
    page.deliver(JSON.stringify({ name: "one", href: "/n/a.md", reason: "load" }));
    page.deliver(JSON.stringify({ name: "two", href: "/n/a.md", reason: "reply" }));
    expect({
      created: page.created.length,
      appended: page.appended.length,
      textContent: page.created[0]?.textContent,
    }).toStrictEqual({ created: 1, appended: 1, textContent: "two reached the agent: reply" });
  });

  it("ignores data that is not JSON, is null, or lacks a string name or href", () => {
    const link = standInLink("/n/a.md");
    const page = runUsedScript([link]);
    const invalid = [
      "not json",
      "null",
      JSON.stringify({ href: "/n/a.md", reason: "load" }),
      JSON.stringify({ name: 3, href: "/n/a.md", reason: "load" }),
      JSON.stringify({ name: "deploy", reason: "load" }),
      JSON.stringify({ name: "deploy", href: 4, reason: "load" }),
    ];
    for (const payload of invalid) {
      page.deliver(payload);
    }
    expect({ flashed: [...link.classes], toasts: page.created.length }).toStrictEqual({
      flashed: [],
      toasts: 0,
    });
  });

  it("shows the toast and removes shown when the 4 s timeout runs", () => {
    const page = runUsedScript([]);
    page.deliver(JSON.stringify({ name: "deploy", href: "/n/a.md", reason: "load" }));
    const shownBefore = page.created[0]?.classes.has("shown");
    for (const timer of page.timers) {
      timer.callback();
    }
    expect({
      shownBefore,
      delays: page.timers.map((timer) => timer.delay),
      shownAfter: page.created[0]?.classes.has("shown"),
    }).toStrictEqual({ shownBefore: true, delays: [4000], shownAfter: false });
  });
});
