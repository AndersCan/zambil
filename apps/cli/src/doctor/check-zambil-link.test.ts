import { describe, expect, test } from "vite-plus/test";
import { checkZambilLink } from "./check-zambil-link.ts";

describe("checkZambilLink with a folder that has a space in its path", () => {
  test("quotes the printed link, so pasting it into a shell makes the link", async () => {
    const result = await checkZambilLink("/opt/other/zambil", {
      searchPath: ["/opt/other"],
      home: "/Users/Jane Doe",
      thisZambil: "/Users/Jane Doe/zambil/dist/main.js",
    });
    expect(result).toEqual({
      level: "warn",
      text: "zambil on your PATH is /opt/other/zambil, which runs /opt/other/zambil, not this zambil /Users/Jane Doe/zambil/dist/main.js.",
      details: ["The hooks run the zambil on your PATH."],
      fixes: [
        "mkdir -p ~/.local/bin && ln -sf '/Users/Jane Doe/zambil/dist/main.js' ~/.local/bin/zambil",
        'export PATH="$HOME/.local/bin:$PATH"',
      ],
    });
  });
});
