import { join } from "node:path";

/**
 * The environment the demo's zambil runs in: the temporary repo is its default repo, and the
 * temporary home holds its config and cache, so nothing is written to the real home or caches.
 */
export function demoEnvironment(
  variables: NodeJS.ProcessEnv,
  repo: string,
  home: string,
): NodeJS.ProcessEnv {
  return {
    ...variables,
    ZAMBIL_REPO: repo,
    HOME: home,
    XDG_CONFIG_HOME: join(home, "config"),
    XDG_CACHE_HOME: join(home, "cache"),
  };
}
