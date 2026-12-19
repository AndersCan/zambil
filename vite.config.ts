import { defineConfig } from "vite-plus";
import { existsSync, globSync } from "node:fs";
import { join } from "node:path";

/** Every project runs with a throwaway home; see scripts/test-isolation/isolate-home.ts. */
const isolateHome = join(import.meta.dirname, "scripts/test-isolation/setup.ts");

/** Only folders become test projects, so a stray file such as `packages/.gitkeep` does not stop the run. */
const packageFolders = globSync("{apps,packages}/*/", { cwd: import.meta.dirname });

/** A folder's own `vite.config.ts` supplies its test part, as AGENTS.md describes. */
function ownConfig(folder: string) {
  const configFile = join(import.meta.dirname, folder, "vite.config.ts");
  return existsSync(configFile) ? { extends: configFile } : {};
}

export default defineConfig({
  staged: {
    "*": "vp check --fix",
  },
  lint: {
    /** The docs site is Astro, checked by its own build. */
    ignorePatterns: ["apps/docs/**"],
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
      "typescript/no-explicit-any": "error",
    },
    options: { typeAware: true, typeCheck: true },
  },
  run: {
    cache: true,
  },
  test: {
    globalSetup: ["./scripts/config/isolate-test-home.ts"],
    projects: [
      ...packageFolders.map((folder) => ({
        ...ownConfig(folder),
        test: { name: folder, root: join(import.meta.dirname, folder), setupFiles: [isolateHome] },
      })),
      { test: { name: "scripts", include: ["scripts/**/*.test.ts"], setupFiles: [isolateHome] } },
    ],
  },
});
