import { describe, expect, test, vi } from "vite-plus/test";
import { checkZambilLink } from "./check-zambil-link.ts";

vi.mock("../install/link-hint.ts", async (importOriginal) => {
  const original = await importOriginal<typeof import("../install/link-hint.ts")>();
  return { ...original, mainPath: () => "/Users/Jane Doe/zambil/dist/main.js" };
});

describe("checkZambilLink with a folder that has a space in its path", () => {
  test("quotes the printed link, so pasting it into a shell makes the link", async () => {
    const result = await checkZambilLink("/usr/local/bin/zambil", {
      searchPath: ["/usr/local/bin"],
      home: "/Users/Jane Doe",
    });
    expect(result).toEqual({
      level: "warn",
      text: "zambil on your PATH is /usr/local/bin/zambil, which runs /usr/local/bin/zambil, not this zambil /Users/Jane Doe/zambil/dist/main.js.",
      details: ["The hooks run the zambil on your PATH."],
      fixes: [
        "mkdir -p ~/.local/bin && ln -sf '/Users/Jane Doe/zambil/dist/main.js' ~/.local/bin/zambil",
        'export PATH="$HOME/.local/bin:$PATH"',
      ],
    });
  });
});
