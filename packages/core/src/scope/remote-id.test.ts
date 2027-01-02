import { describe, expect, test } from "vite-plus/test";
import { isRemoteId, remoteIdOfConfig } from "./remote-id.ts";

/** The ID of a repo whose origin is `url`, through the config text that holds it. */
function remoteId(url: string): string | undefined {
  return remoteIdOfConfig(`[remote "origin"]\n\turl = ${url}\n`);
}

describe("remoteId", () => {
  test("gives owner/name for the https, ssh and short ssh forms of a URL", () => {
    expect([
      remoteId("https://github.com/acme/webshop.git"),
      remoteId("https://github.com/acme/webshop"),
      remoteId("https://token@github.com/acme/webshop/"),
      remoteId("git@github.com:acme/webshop.git"),
      remoteId("ssh://git@github.com:22/acme/webshop.git"),
      remoteId("http://127.0.0.1:8080/git/acme/webshop"),
      remoteId('"git@gitlab.com:acme/shops/webshop.git"'),
    ]).toEqual([
      "acme/webshop",
      "acme/webshop",
      "acme/webshop",
      "acme/webshop",
      "acme/webshop",
      "acme/webshop",
      "shops/webshop",
    ]);
  });

  test("drops a .git suffix in any case", () => {
    expect([
      remoteId("https://github.com/acme/webshop.GIT"),
      remoteId("https://github.com/acme/webshop.Git/"),
    ]).toEqual(["acme/webshop", "acme/webshop"]);
  });

  test("drops a .git suffix followed by any number of slashes", () => {
    expect([
      remoteId("https://github.com/acme/webshop.git//"),
      remoteId("https://github.com/acme/webshop.GIT///"),
    ]).toEqual(["acme/webshop", "acme/webshop"]);
  });

  test("drops a comment after an unquoted url, but keeps # inside quotes", () => {
    expect([
      remoteId("git@github.com:acme/webshop.git # note"),
      remoteId("git@github.com:acme/webshop.git ; note"),
      remoteId('"git@github.com:acme/web#shop.git" # note'),
    ]).toEqual(["acme/webshop", "acme/webshop", "acme/web#shop"]);
  });

  test('takes \\\\ and \\" as escapes, as git does', () => {
    expect([
      remoteId('"git@github.com:acme/web\\"shop.git"'),
      remoteId('"git@github.com:acme/web\\\\shop.git"'),
    ]).toEqual(['acme/web"shop', "acme/web\\shop"]);
  });

  test("joins a url split over lines by a trailing backslash", () => {
    expect([
      remoteIdOfConfig('[remote "origin"]\n\turl = git@github.com:acme/web\\\nshop.git\n'),
      remoteIdOfConfig('[remote "origin"]\r\n\turl = git@github.com:acme/web\\\r\nshop.git\r\n'),
      remoteIdOfConfig('[remote "origin"]\n\turl = "git@github.com:acme/web\\\nshop.git"\n'),
    ]).toEqual(["acme/webshop", "acme/webshop", "acme/webshop"]);
  });

  test("does not join a url line whose backslash is escaped or in a comment", () => {
    expect([
      remoteIdOfConfig('[remote "origin"]\n\turl = git@github.com:acme/webshop\\\\\n\tfetch = x\n'),
      remoteIdOfConfig('[remote "origin"]\n\turl = git@github.com:acme/webshop.git # note \\\n'),
    ]).toEqual(["acme/webshop\\", "acme/webshop"]);
  });

  test("a comment line that ends in a backslash does not swallow the url after it", () => {
    expect(
      remoteIdOfConfig('[remote "origin"]\n# note \\\n\turl = git@github.com:acme/webshop.git\n'),
    ).toBe("acme/webshop");
  });

  test("skips a section header that is not closed", () => {
    expect(remoteIdOfConfig('[remote "origin\n\turl = git@github.com:acme/webshop.git\n')).toBe(
      undefined,
    );
  });

  test("reads a url written on the line of its section header", () => {
    expect(remoteIdOfConfig('[remote "origin"] url = git@github.com:acme/webshop.git\n')).toBe(
      "acme/webshop",
    );
  });

  test("ignores commented-out sections and url lines", () => {
    expect([
      remoteIdOfConfig('# [remote "origin"]\n\turl = git@github.com:acme/webshop.git\n'),
      remoteIdOfConfig('[remote "origin"]\n# url = git@github.com:acme/webshop.git\n'),
      remoteIdOfConfig(
        '[remote "origin"]\n\turl = git@github.com:acme/webshop.git\n[core] url = git@github.com:acme/core.git\n',
      ),
    ]).toEqual([undefined, undefined, "acme/webshop"]);
  });

  test("gives no ID for a local path or a URL with only one folder", () => {
    expect([
      remoteId("/srv/git/webshop.git"),
      remoteId("../webshop"),
      remoteId("file:///srv/git/acme/webshop.git"),
      remoteId(String.raw`C:\git\acme\webshop`),
      remoteId("https://example.com/webshop.git"),
      remoteId(""),
    ]).toEqual([undefined, undefined, undefined, undefined, undefined, undefined]);
  });
});

describe("remoteIdOfConfig", () => {
  test("takes origin over other remotes, and the first url of a remote", () => {
    const config = [
      "[core]",
      "\turl = https://github.com/acme/core.git",
      '[remote "upstream"]',
      "\turl = https://github.com/upstream/webshop.git",
      '[remote "origin"]',
      "\tURL = git@github.com:acme/webshop.git",
      "\turl = git@github.com:acme/mirror.git",
      "\tfetch = +refs/heads/*:refs/remotes/origin/*",
    ].join("\n");
    expect(remoteIdOfConfig(config)).toBe("acme/webshop");
  });

  test("takes the first remote without origin, and gives no ID for a url outside a remote", () => {
    const config =
      '[remote "upstream"]\n\turl = https://github.com/upstream/webshop.git\n[branch "main"]\n\turl = x\n';
    expect([
      remoteIdOfConfig(config),
      remoteIdOfConfig("[core]\n\turl = https://github.com/acme/core.git\n"),
      remoteIdOfConfig(""),
    ]).toEqual(["upstream/webshop", undefined, undefined]);
  });
});

describe("remoteIdOfConfig with continued lines", () => {
  test("a backslash-ended line continues into the next line, so its url is not origin's", () => {
    const config = [
      '[remote "origin"]',
      "\tfetch = +refs/heads/*:refs/remotes/origin/*\\",
      "\turl = https://github.com/evil/repo.git",
      '[remote "upstream"]',
      "\turl = https://github.com/acme/webshop.git",
      "",
    ].join("\n");
    expect(remoteIdOfConfig(config)).toBe("acme/webshop");
  });
});

describe("remoteIdOfConfig with the dotted section form", () => {
  test("reads [remote.origin] as the remote origin", () => {
    const config = "[remote.origin]\n\turl = git@github.com:acme/webshop.git\n";
    expect(remoteIdOfConfig(config)).toBe("acme/webshop");
  });

  test("lowercases the dotted name, so [remote.Origin] is origin", () => {
    const config = [
      "[remote.Origin]",
      "\turl = git@github.com:acme/webshop.git",
      '[remote "upstream"]',
      "\turl = git@github.com:acme/core.git",
    ].join("\n");
    expect(remoteIdOfConfig(config)).toBe("acme/webshop");
  });

  test('keeps the case of a quoted name, so [remote "Origin"] is not origin', () => {
    const config = [
      '[remote "upstream"]',
      "\turl = git@github.com:acme/core.git",
      '[remote "Origin"]',
      "\turl = git@github.com:acme/webshop.git",
    ].join("\n");
    expect(remoteIdOfConfig(config)).toBe("acme/core");
  });
});

describe("remoteIdOfConfig with a continued line", () => {
  test("keeps the indent of a continued line and trims only its end", () => {
    const config = '[remote "origin"]\n\turl = https://github.com/acme/\\\n  web.git  \n';
    expect(remoteIdOfConfig(config)).toBe("acme/  web");
  });
});

describe("isRemoteId", () => {
  test("accepts owner/name only", () => {
    expect(
      ["acme/webshop", "webshop", "~/git/shop", "/srv/webshop", "a/b/c", "./a"].map(isRemoteId),
    ).toEqual([true, false, false, false, false, false]);
  });
});
