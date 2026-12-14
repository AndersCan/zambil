import { isolateHome } from "./isolate-home.ts";

/** Vitest setup file: isolates every test file that loads it. */
function main(): void {
  isolateHome();
}

main();
