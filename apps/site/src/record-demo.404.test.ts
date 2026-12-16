import { describe, expect, test } from "vite-plus/test";
import type { Demo } from "./demo.ts";
import { SHOWN_REPO } from "./demo.ts";
import demoJson from "./demo.json" with { type: "json" };

const demo: Demo = demoJson;

describe("the load command the page shows (#404)", () => {
  test("names the notes folder the page shows, so it runs as written", () => {
    expect(demo.load.command).toBe(`zambil load deploy-shop --repo ${SHOWN_REPO}`);
  });
});
