// @ts-check
import sitemap from "@astrojs/sitemap";
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import starlightLlmsTxt from "starlight-llms-txt";

export default defineConfig({
  site: "https://anderscan.github.io",
  base: "/zambil",
  devToolbar: { enabled: false },
  /** Bundle js-yaml: the prerender chunk would otherwise load the root js-yaml 5, which has no default export. */
  vite: { environments: { prerender: { resolve: { noExternal: ["js-yaml"] } } } },
  integrations: [
    sitemap(),
    starlight({
      title: "zambil",
      description: "Give your coding agent the right notes at the right time.",
      logo: {
        light: "./src/assets/logo-light.svg",
        dark: "./src/assets/logo-dark.svg",
        alt: "zambil",
        replacesTitle: true,
      },
      favicon: "/favicon.svg",
      social: [{ icon: "github", label: "GitHub", href: "https://github.com/AndersCan/zambil" }],
      editLink: { baseUrl: "https://github.com/AndersCan/zambil/edit/main/apps/docs/" },
      plugins: [
        starlightLlmsTxt({
          projectName: "zambil",
          description:
            "zambil adds notes from a folder of Markdown files to the sessions of a coding agent (Claude Code, OpenCode, Pi), at the moment they apply.",
          details: [
            "Set up zambil (Node 24 or later):",
            "",
            "1. `npm install -g zambil`",
            "2. `zambil init` makes `~/zambil-notes` and connects it to Claude Code. Add `--harness opencode` or `--harness pi` for those harnesses.",
            "3. In a new session, type `z:zambil-welcome` in a prompt.",
            "4. `zambil doctor` checks the setup and prints a fix for each problem.",
          ].join("\n"),
          /** Pages sort by name otherwise, which puts the quick start after the guides. */
          promote: ["index", "quick-start", "guides/write-notes"],
          customSelectors: { all: [".sl-anchor-link"] },
        }),
      ],
      sidebar: [
        {
          label: "Start here",
          items: ["quick-start", { label: "Watch a session", link: "/demo/" }],
        },
        {
          label: "Guides",
          items: [
            "guides/write-notes",
            "guides/harnesses",
            "guides/obsidian",
            "guides/host",
            "guides/troubleshooting",
            "guides/update-and-uninstall",
          ],
        },
        { label: "Reference", items: ["reference/notes", "reference/commands"] },
      ],
    }),
  ],
});
