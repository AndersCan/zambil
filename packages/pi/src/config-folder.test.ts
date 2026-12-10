import { describe, expect, test } from "vite-plus/test";
import { configFolder } from "./config-folder.ts";

/**
 * Pi 0.73.1 getAgentDir (dist/config.js): `if (envDir) return expandTildePath(envDir)`, so an empty
 * PI_CODING_AGENT_DIR means the default folder, and `~` or `~/...` is under the home folder.
 */
describe("the Pi agent folder, as Pi itself resolves PI_CODING_AGENT_DIR", () => {
  test("expands a leading ~/ to the home folder", () => {
    expect(
      configFolder({ home: "/home/u", variables: { PI_CODING_AGENT_DIR: "~/pi-agent" } }),
    ).toBe("/home/u/pi-agent");
  });

  test("treats an empty value as unset", () => {
    expect(configFolder({ home: "/home/u", variables: { PI_CODING_AGENT_DIR: "" } })).toBe(
      "/home/u/.pi/agent",
    );
  });

  test("takes exactly ~ as the home folder", () => {
    expect(configFolder({ home: "/home/u", variables: { PI_CODING_AGENT_DIR: "~" } })).toBe(
      "/home/u",
    );
  });

  test("uses any other value as given", () => {
    expect(
      configFolder({ home: "/home/u", variables: { PI_CODING_AGENT_DIR: "/srv/pi-agent" } }),
    ).toBe("/srv/pi-agent");
  });
});
