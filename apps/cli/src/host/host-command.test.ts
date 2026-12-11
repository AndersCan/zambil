import type { CommandOutput, CommandRunOptions } from "../command.ts";
import {
  defaultPort,
  describeListenError,
  editorBundlePath,
  type HostFiles,
  runHost,
} from "./host-command.ts";
import { describe, expect, test } from "vite-plus/test";
import { createServer } from "node:net";
import { writeTestRepo } from "@zambil/core/write-test-repo";

interface Captured {
  stdout: string;
  stderr: string;
}

interface RunWithOptions {
  captured: Captured;
  onWrite?: () => void;
  files?: HostFiles;
}

/** Runs `runHost` with `args`. Output goes to `captured`. `onWrite` runs after each write to standard output. */
function runWith(args: string[], options: RunWithOptions): Promise<number> {
  const output: CommandOutput = {
    write: (text: string) => {
      options.captured.stdout += text;
      options.onWrite?.();
    },
    error: (text: string) => {
      options.captured.stderr += text;
    },
  };
  const runOptions: CommandRunOptions = {
    args,
    config: { environment: { home: "/home/ada", workingFolder: "/" } },
    input: { readAll: () => Promise.reject(new Error("read standard input")) },
    output,
    now: new Date(2026, 10, 27),
  };
  return runHost(runOptions, options.files);
}

/** Runs `runHost` and stops it as soon as it prints its address, so that it returns 0. */
function runUntilPrinted(args: string[]): { code: Promise<number>; captured: Captured } {
  const captured: Captured = { stdout: "", stderr: "" };
  const code = runWith(args, { captured, onWrite: () => process.emit("SIGINT") });
  return { code, captured };
}

function listenerCounts() {
  return {
    sigint: process.listenerCount("SIGINT"),
    sigterm: process.listenerCount("SIGTERM"),
  };
}

const usageLine = "Usage: zambil host [--port <number>] [--host <address>] [--repo <path>]";

describe("runHost", () => {
  test("an unknown option returns 2 and prints the usage", async () => {
    const captured: Captured = { stdout: "", stderr: "" };
    const code = await runWith(["--qqqqqqqq"], { captured });
    expect(code).toBe(2);
    expect(captured.stderr).toMatch(usageLine);
  });

  test("a positional argument returns 2 and prints the usage", async () => {
    const captured: Captured = { stdout: "", stderr: "" };
    const code = await runWith(["stray"], { captured });
    expect(code).toBe(2);
    expect(captured.stderr).toMatch(usageLine);
  });

  test("a port that is not a whole number from 0 to 65535 returns 2 with the reason", async () => {
    const ports = ["", "-1", "1.5", "0x10", "65536"];
    const outcomes = await Promise.all(
      ports.map(async (port) => {
        const captured: Captured = { stdout: "", stderr: "" };
        const code = await runWith([`--port=${port}`], { captured });
        return { code, stderr: captured.stderr, stdout: captured.stdout };
      }),
    );
    const reason = `zambil host: --port needs a whole number from 0 to 65535.\n${usageLine}\n`;
    expect(outcomes).toStrictEqual(ports.map(() => ({ code: 2, stderr: reason, stdout: "" })));
  });

  test("the highest port, 65535, is accepted and printed", async () => {
    const root = await writeTestRepo({ "a.md": "---\nhooks: session-start\n---\nA.\n" });
    const { code, captured } = runUntilPrinted(["--port=65535", "--repo", root]);
    expect(await code).toBe(0);
    expect(captured.stdout).toStrictEqual("zambil host: http://127.0.0.1:65535\n");
  });

  test("without --port, the host uses the default port and reports it when it is in use", async () => {
    const root = await writeTestRepo({ "a.md": "---\nhooks: session-start\n---\nA.\n" });
    const blocker = createServer();
    await new Promise<void>((resolve) => blocker.listen(defaultPort, "127.0.0.1", () => resolve()));
    try {
      const captured: Captured = { stdout: "", stderr: "" };
      const code = await runWith(["--repo", root], { captured });
      expect(code).toBe(1);
      expect(captured.stderr).toStrictEqual(`zambil host: port ${defaultPort} is in use\n`);
    } finally {
      await new Promise<void>((resolve) => blocker.close(() => resolve()));
    }
  });

  test("a note page names the --repo the host was given in the command it prints", async () => {
    const root = await writeTestRepo({
      "a.md": "---\nhooks: session-start\n---\nSee [[b]].\n",
      "b.md": "---\nhooks: session-start\n---\nB.\n",
    });
    const captured: Captured = { stdout: "", stderr: "" };
    const printed = Promise.withResolvers<string>();
    const code = runWith(["--port=0", "--repo", root], {
      captured,
      onWrite: () => printed.resolve(captured.stdout),
    });
    const origin = (await printed.promise).replace("zambil host: ", "").trim();
    const page = await fetch(new URL(`/path/${encodeURIComponent("a.md")}`, origin));
    process.emit("SIGINT");
    expect(await code).toBe(0);
    expect(await page.text()).toMatch(/zambil load b --repo/);
  });

  test("a port in use is named in the reason, and returns 1", async () => {
    const root = await writeTestRepo({ "a.md": "---\nhooks: session-start\n---\nA.\n" });
    const blocker = createServer();
    await new Promise<void>((resolve) => blocker.listen(0, "127.0.0.1", () => resolve()));
    try {
      const address = blocker.address();
      if (address === null || typeof address === "string") {
        throw new Error("blocking server has no port");
      }
      const captured: Captured = { stdout: "", stderr: "" };
      const code = await runWith([`--port=${address.port}`, "--repo", root], { captured });
      expect({ code, captured }).toStrictEqual({
        code: 1,
        captured: { stdout: "", stderr: `zambil host: port ${address.port} is in use\n` },
      });
    } finally {
      await new Promise<void>((resolve) => blocker.close(() => resolve()));
    }
  });

  test("the printed line is the origin of the address, without a trailing slash", async () => {
    const root = await writeTestRepo({ "a.md": "---\nhooks: session-start\n---\nA.\n" });
    const { code, captured } = runUntilPrinted(["--port=0", "--repo", root]);
    expect(await code).toBe(0);
    expect(captured.stdout).toMatch(/^zambil host: http:\/\/127\.0\.0\.1:\d+\n$/);
    expect(captured.stderr).toStrictEqual("");
  });

  test("an empty --host returns 2 with the reason", async () => {
    const captured: Captured = { stdout: "", stderr: "" };
    const code = await runWith(["--host", "", "--port=0"], { captured });
    const reason = `zambil host: --host needs an address, such as 0.0.0.0.\n${usageLine}\n`;
    expect({ code, ...captured }).toStrictEqual({ code: 2, stdout: "", stderr: reason });
  });

  test("--host 0.0.0.0 prints a 127.0.0.1 address to open and warns that anyone can reach it", async () => {
    const root = await writeTestRepo({ "a.md": "---\nhooks: session-start\n---\nA.\n" });
    const { code, captured } = runUntilPrinted(["--host", "0.0.0.0", "--port=0", "--repo", root]);
    expect(await code).toBe(0);
    expect(captured.stdout).toMatch(/^zambil host: http:\/\/127\.0\.0\.1:\d+\n$/);
    expect(captured.stderr).toStrictEqual(
      "zambil host: listening on 0.0.0.0; anyone who can reach this port can read and edit your notes.\n",
    );
  });

  test("after it stops, it removes its SIGINT and SIGTERM listeners", async () => {
    const root = await writeTestRepo({ "a.md": "---\nhooks: session-start\n---\nA.\n" });
    const before = listenerCounts();
    const { code } = runUntilPrinted(["--port=0", "--repo", root]);
    expect(await code).toBe(0);
    expect(listenerCounts()).toStrictEqual(before);
  });
});

test("a listen error other than a port in use is printed as text", () => {
  const failure = { error: new Error("listen EACCES: permission denied"), port: 80 };
  expect(describeListenError(failure)).toStrictEqual(
    "zambil host: Error: listen EACCES: permission denied",
  );
});

describe("runHost editor bundle", () => {
  test("GET /assets/editor.js is 200 with the bundle, and the Edit page loads it", async () => {
    const root = await writeTestRepo({ "a.md": "---\nhooks: session-start\n---\nA.\n" });
    const bundle = "export const editor = 1;";
    const captured: Captured = { stdout: "", stderr: "" };
    const printed = Promise.withResolvers<string>();
    const code = runWith(["--port=0", "--repo", root], {
      captured,
      onWrite: () => printed.resolve(captured.stdout),
      files: { readEditorScript: () => Promise.resolve(bundle) },
    });
    const origin = (await printed.promise).replace("zambil host: ", "").trim();
    const asset = await fetch(new URL("/assets/editor.js", origin));
    const edit = await fetch(new URL(`/edit/${encodeURIComponent("a.md")}`, origin));
    const page = await edit.text();
    process.emit("SIGINT");
    expect(await code).toBe(0);
    expect(asset.status).toBe(200);
    expect(asset.headers.get("content-type")).toMatch(/^text\/javascript/);
    expect(await asset.text()).toBe(bundle);
    expect(page).toMatch(/src="\/assets\/editor\.js"/);
  });

  test("without a readable bundle, GET /assets/editor.js is 404", async () => {
    const root = await writeTestRepo({ "a.md": "---\nhooks: session-start\n---\nA.\n" });
    const captured: Captured = { stdout: "", stderr: "" };
    const printed = Promise.withResolvers<string>();
    const code = runWith(["--port=0", "--repo", root], {
      captured,
      onWrite: () => printed.resolve(captured.stdout),
      files: { readEditorScript: () => Promise.resolve(undefined) },
    });
    const origin = (await printed.promise).replace("zambil host: ", "").trim();
    const asset = await fetch(new URL("/assets/editor.js", origin));
    process.emit("SIGINT");
    expect(await code).toBe(0);
    expect(asset.status).toBe(404);
  });
});

describe("runHost playground", () => {
  test("GET /playground?step=start is 200 and its page is titled Playground", async () => {
    const root = await writeTestRepo({ "a.md": "---\nhooks: session-start\n---\nA.\n" });
    const captured: Captured = { stdout: "", stderr: "" };
    const printed = Promise.withResolvers<string>();
    const code = runWith(["--port=0", "--repo", root], {
      captured,
      onWrite: () => printed.resolve(captured.stdout),
    });
    const origin = (await printed.promise).replace("zambil host: ", "").trim();
    const response = await fetch(new URL("/playground?step=start", origin), {
      headers: { host: new URL(origin).host },
    });
    const body = await response.text();
    process.emit("SIGINT");
    expect(await code).toBe(0);
    expect({
      status: response.status,
      title: /<title>([^<]*)<\/title>/.exec(body)?.[1],
    }).toEqual({ status: 200, title: "Playground" });
  });
});

describe("editorBundlePath", () => {
  test("from source, the bundle is in the package's dist folder", () => {
    const path = editorBundlePath({
      filename: "/pkg/apps/cli/src/host/host-command.ts",
      dirname: "/pkg/apps/cli/src/host",
    });
    expect(path).toBe("/pkg/apps/cli/dist/editor.js");
  });

  test("built, the bundle sits beside main.js", () => {
    const path = editorBundlePath({ filename: "/pkg/dist/main.js", dirname: "/pkg/dist" });
    expect(path).toBe("/pkg/dist/editor.js");
  });
});
