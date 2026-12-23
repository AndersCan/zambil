import { expect, test } from "vite-plus/test";
import { parseUserConfig } from "./parse-user-config.ts";
import { right } from "../either.ts";

test("reads a config that starts with a byte order mark", () => {
  expect(parseUserConfig('\uFEFF{"repo":"~/notes"}')).toEqual(right({ repo: "~/notes" }));
});
