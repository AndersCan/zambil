import { defineConfig } from "vite-plus";

/**
 * The npm package. Node does not run TypeScript inside `node_modules`, so the package holds
 * JavaScript. The workspace packages go into the bundle, and `dependencies` stay outside it. Every
 * file goes into the root of `dist`, which `mainPath` and `parserKey` rely on. The browser editor
 * bundles its CodeMirror packages, since the page cannot resolve `node_modules`.
 */
export default defineConfig({
  pack: [
    {
      entry: ["src/main.ts"],
      format: ["esm"],
      platform: "node",
      target: "node24",
      outDir: "dist",
      fixedExtension: false,
      dts: false,
      deps: { alwaysBundle: [/^@zambil\//] },
    },
    {
      entry: { editor: "../../packages/host/src/editor/editor-main.ts" },
      format: ["esm"],
      platform: "browser",
      outDir: "dist",
      fixedExtension: false,
      dts: false,
      minify: true,
      deps: { alwaysBundle: [/.*/] },
    },
  ],
});
