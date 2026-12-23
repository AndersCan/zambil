import { describe, expect, test } from "vite-plus/test";
import { installHooks, listZambilHooks, uninstallHooks } from "./settings-hooks.ts";

const command =
  "NODE_COMPILE_CACHE=/home/ada/.cache/zambil/node-compile-cache /home/ada/.local/bin/zambil hook --repo /home/ada/notes";

const zambil = { type: "command", command, timeout: 10 };

const lint = { type: "command", command: "npm run lint" };

/** Settings with other keys, a hook of the user, and a zambil hook from an older install. */
const settings = {
  model: "opus",
  permissions: { allow: ["Bash(npm test)"] },
  hooks: {
    SubagentStart: [{ matcher: "Bash", hooks: [lint] }],
    Stop: [{ hooks: [lint, { type: "command", command: "zambil hook", timeout: 10 }] }],
    SessionEnd: [],
  },
};

describe("installHooks", () => {
  test("adds one zambil hook per named hook, removes the others and keeps the rest", () => {
    const installed = installHooks(settings, {
      command,
      hookNames: ["UserPromptSubmit", "SubagentStart"],
    });
    expect(installed).toEqual({
      ok: true,
      value: {
        model: "opus",
        permissions: { allow: ["Bash(npm test)"] },
        hooks: {
          SubagentStart: [{ matcher: "Bash", hooks: [lint] }, { hooks: [zambil] }],
          Stop: [{ hooks: [lint] }],
          SessionEnd: [],
          UserPromptSubmit: [{ hooks: [zambil] }],
        },
      },
    });
  });

  test("gives the same settings on a second run, and updates the command in its place", () => {
    const hookNames = ["UserPromptSubmit", "Stop"];
    const first = installHooks(settings, { command, hookNames });
    if (!first.ok) throw new Error(first.error);
    const second = installHooks(first.value, { command, hookNames });
    const moved = installHooks(first.value, {
      command: "/opt/zambil hook --repo /notes",
      hookNames,
    });
    if (!moved.ok) throw new Error(moved.error);
    expect({ second, stop: moved.value.hooks }).toEqual({
      second: first,
      stop: {
        SubagentStart: [{ matcher: "Bash", hooks: [lint] }],
        Stop: [
          {
            hooks: [
              lint,
              { type: "command", command: "/opt/zambil hook --repo /notes", timeout: 10 },
            ],
          },
        ],
        SessionEnd: [],
        UserPromptSubmit: [
          { hooks: [{ type: "command", command: "/opt/zambil hook --repo /notes", timeout: 10 }] },
        ],
      },
    });
  });

  test("moves a zambil hook out of a group with a matcher and keeps one zambil hook per event", () => {
    const old = { type: "command", command: "zambil hook" };
    const narrow = {
      hooks: { SubagentStart: [{ matcher: "Bash", hooks: [lint, old] }, { hooks: [old, old] }] },
    };
    const twice = { hooks: { Stop: [{ hooks: [old, lint, old] }] } };
    const hookNames = ["SubagentStart", "Stop"];
    expect([
      installHooks(narrow, { command, hookNames }),
      installHooks(twice, { command, hookNames }),
    ]).toEqual([
      {
        ok: true,
        value: {
          hooks: {
            SubagentStart: [{ matcher: "Bash", hooks: [lint, zambil] }],
            Stop: [{ hooks: [zambil] }],
          },
        },
      },
      {
        ok: true,
        value: {
          hooks: { Stop: [{ hooks: [zambil, lint] }], SubagentStart: [{ hooks: [zambil] }] },
        },
      },
    ]);
  });

  test("keeps the matcher and the fields of a zambil handler that a user tuned", () => {
    const custom = { ...zambil, timeout: 30, statusMessage: "zambil notes" };
    const tuned = { hooks: { SubagentStart: [{ matcher: "Bash", hooks: [lint, custom] }] } };
    const moved = installHooks(tuned, { command, hookNames: ["SubagentStart"] });
    expect(moved).toEqual({
      ok: true,
      value: {
        hooks: {
          SubagentStart: [{ matcher: "Bash", hooks: [lint, { ...custom, command }] }],
        },
      },
    });
  });

  test("refuses settings whose hooks it cannot read", () => {
    const results = [
      installHooks({ hooks: [] }, { command, hookNames: ["UserPromptSubmit"] }),
      installHooks({ hooks: { Stop: {} } }, { command, hookNames: ["UserPromptSubmit"] }),
    ];
    expect(results).toEqual([
      { ok: false, error: "its `hooks` value is not an object" },
      { ok: false, error: "its `hooks.Stop` value is not a list" },
    ]);
  });
});

describe("listZambilHooks", () => {
  test("lists the zambil command lines per event and leaves out the user's hooks", () => {
    expect([listZambilHooks(settings), listZambilHooks({}), listZambilHooks({ hooks: 1 })]).toEqual(
      [
        { ok: true, value: { Stop: ["zambil hook"] } },
        { ok: true, value: {} },
        { ok: false, error: "its `hooks` value is not an object" },
      ],
    );
  });
});

describe("uninstallHooks", () => {
  test("removes every zambil hook and leaves the settings as they were before the install", () => {
    const empty = { model: "opus" };
    const installed = installHooks(empty, { command, hookNames: ["UserPromptSubmit"] });
    if (!installed.ok) throw new Error(installed.error);
    expect([
      uninstallHooks(settings),
      uninstallHooks(installed.value),
      uninstallHooks(empty),
    ]).toEqual([
      {
        ok: true,
        value: {
          model: "opus",
          permissions: { allow: ["Bash(npm test)"] },
          hooks: {
            SubagentStart: [{ matcher: "Bash", hooks: [lint] }],
            Stop: [{ hooks: [lint] }],
            SessionEnd: [],
          },
        },
      },
      { ok: true, value: empty },
      { ok: true, value: empty },
    ]);
  });
});

describe("a user's command that only mentions zambil hook", () => {
  test("installHooks keeps the user's hook", () => {
    const userHook = { type: "command", command: "echo run zambil hook later" };
    const installed = installHooks(
      { hooks: { Stop: [{ hooks: [userHook] }] } },
      { command, hookNames: ["Stop"] },
    );
    expect(installed).toEqual({
      ok: true,
      value: { hooks: { Stop: [{ hooks: [userHook] }, { hooks: [zambil] }] } },
    });
  });

  test("uninstallHooks keeps a user's hook with a quoted ; before zambil hook", () => {
    const userHook = { type: "command", command: 'echo "done; zambil hook later"' };
    const mine = { type: "command", command: "echo mine" };
    const settingsWithUserHooks = { hooks: { Stop: [{ hooks: [userHook, mine] }] } };
    expect(uninstallHooks(settingsWithUserHooks)).toEqual({
      ok: true,
      value: { hooks: { Stop: [{ hooks: [userHook, mine] }] } },
    });
  });
});

describe("shell escapes outside and inside double quotes", () => {
  function hookWith(line: string) {
    return { hooks: { Stop: [{ hooks: [{ type: "command", command: line }] }] } };
  }

  test("an escaped quote is a literal, so the ; after it starts zambil's command", () => {
    const line = String.raw`echo \"done; zambil hook --repo /n\"`;
    expect(listZambilHooks(hookWith(line))).toEqual({ ok: true, value: { Stop: [line] } });
  });

  test("an escaped single quote outside quotes is also a literal", () => {
    const line = String.raw`echo \'x; zambil hook y\'`;
    expect(listZambilHooks(hookWith(line))).toEqual({ ok: true, value: { Stop: [line] } });
  });

  test("a single-quoted ; before zambil hook is not a boundary", () => {
    expect(listZambilHooks(hookWith("echo 'run; zambil hook prompt'"))).toEqual({
      ok: true,
      value: {},
    });
  });

  test("an escaped quote inside double quotes keeps the text quoted", () => {
    expect(listZambilHooks(hookWith('echo "a \\" b; zambil hook x"'))).toEqual({
      ok: true,
      value: {},
    });
  });
});

describe("a program path with an apostrophe", () => {
  const quoted = String.raw`'/home/o'\''brien/bin/zambil' hook --repo '/home/o/notes'`;
  const hook = { type: "command", command: quoted, timeout: 10 };

  test("installHooks twice keeps one zambil hook, listZambilHooks finds it, uninstallHooks removes it", () => {
    const once = installHooks({}, { command: quoted, hookNames: ["Stop"] });
    if (!once.ok) throw new Error(once.error);
    const twice = installHooks(once.value, { command: quoted, hookNames: ["Stop"] });
    if (!twice.ok) throw new Error(twice.error);
    expect([twice.value, listZambilHooks(twice.value), uninstallHooks(twice.value)]).toEqual([
      { hooks: { Stop: [{ hooks: [hook] }] } },
      { ok: true, value: { Stop: [quoted] } },
      { ok: true, value: {} },
    ]);
  });
});
