import { describe, expect, test } from "vite-plus/test";
import type { Demo } from "./demo.ts";
import demoJson from "./demo.json" with { type: "json" };

const demo: Demo = demoJson;

interface OfferedLoadOptions {
  name: string;
}

/** The load attribute the offer in the prompt context gives for the named note. */
function offeredLoad(promptContext: string, options: OfferedLoadOptions): string | undefined {
  const tag = promptContext.split("\n").find((line) => line.includes(`name="${options.name}"`));
  return tag?.match(/load="([^"]*)"/)?.[1];
}

describe("the load command the page shows (#404)", () => {
  test("matches the load command the offer gives", () => {
    const offered = offeredLoad(demo.promptContext, { name: "deploy-shop" });
    expect(demo.load.command).toBe(offered);
  });

  test("is exactly the offer's words, with no --repo since the notes folder is the default", () => {
    expect(demo.load.command.split(" ")).toEqual(["zambil", "load", "deploy-shop"]);
  });
});
