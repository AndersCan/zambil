import { buildNoteTree, findFolder, type NoteFolder, type PlacedNote } from "../nav/note-tree.ts";
import {
  type CreateRequestBody,
  routeCreate,
  type RouteCreateOptions,
  routeNewPage,
  type RouteNewPageOptions,
} from "./route-create.ts";
import { describe, expect, test } from "vite-plus/test";
import { folderPath as folderHref, newNotePath } from "../server/route-notes.ts";
import { left, right } from "@zambil/core/either";
import { type NewNoteFields, type NewNoteForm, newNotePage } from "./new-note-form.ts";
import type { CreateNoteText } from "../server/host-types.ts";
import { formFakes } from "../server/form-fakes.ts";

const token = "test-token";

function placed(path: string): PlacedNote {
  return {
    name: path,
    href: `/path/${encodeURIComponent(path)}`,
    description: undefined,
    tags: [],
    hooks: [],
    path,
  };
}

const tree = buildNoteTree([
  placed("top.md"),
  placed("ops/deploy.md"),
  placed("ops/inner/x.md"),
  placed("my notes/a.md"),
]);

function folderAt(path: string): NoteFolder {
  const found = findFolder(tree, { path });
  if (found === undefined) throw new Error(`no folder at ${path}`);
  return found;
}

interface PageOfOptions {
  folderPath: string;
  fields: NewNoteFields;
  message: string | undefined;
}

// The page as the contract builds it: the folder's links, its label, the run's token.
function pageOf(options: PageOfOptions): string {
  return newNotePage(options.fields, {
    action: newNotePath(options.folderPath),
    cancelHref: folderHref(options.folderPath),
    token,
    message: options.message,
  });
}

const emptyFields: NewNoteFields = { name: "", description: "", body: "", hooks: [] };
const postedFields: NewNoteFields = {
  name: "Plan",
  description: "About it.",
  body: "Line one\nLine two\n",
  hooks: [],
};

type FormFields = Partial<NewNoteForm>;

function formBody(fields: FormFields): string {
  const params = new URLSearchParams();
  if (fields.name !== undefined) params.append("name", fields.name);
  if (fields.description !== undefined) params.append("description", fields.description);
  if (fields.body !== undefined) params.append("body", fields.body);
  if (fields.token !== undefined) params.append("token", fields.token);
  return params.toString();
}

function postNew(requestPath: string, fields: FormFields): CreateRequestBody {
  return { requestPath, body: formBody(fields) };
}

function createOptionsFor(create: CreateNoteText): RouteCreateOptions {
  return { tree, token, create };
}

const pageOptions: RouteNewPageOptions = { tree, token };

describe("routeNewPage contract", () => {
  test("gives the folder and its new-note page for /new/ and the folder's encoded path", () => {
    const result = routeNewPage("/new/ops", pageOptions);
    expect(result).toStrictEqual({
      ok: true,
      value: {
        folder: folderAt("ops"),
        body: pageOf({ folderPath: "ops", fields: emptyFields, message: undefined }),
      },
    });
  });

  test("decodes the text after /new/ whole, so an encoded slash names the same folder as a raw one", () => {
    const expected = {
      ok: true,
      value: {
        folder: folderAt("ops/inner"),
        body: pageOf({ folderPath: "ops/inner", fields: emptyFields, message: undefined }),
      },
    };
    const results = [
      routeNewPage("/new/ops%2Finner", pageOptions),
      routeNewPage("/new/ops/inner", pageOptions),
    ];
    expect(results).toStrictEqual([expected, expected]);
  });

  test("gives the root for an empty rest: label Notes, action /new/, cancel to /", () => {
    const result = routeNewPage("/new/", pageOptions);
    expect(result).toStrictEqual({
      ok: true,
      value: {
        folder: folderAt(""),
        body: pageOf({ folderPath: "", fields: emptyFields, message: undefined }),
      },
    });
  });

  test("labels a folder with its repo-relative path and encodes its action and cancel links", () => {
    const result = routeNewPage("/new/my%20notes", pageOptions);
    expect(result).toStrictEqual({
      ok: true,
      value: {
        folder: folderAt("my notes"),
        body: pageOf({ folderPath: "my notes", fields: emptyFields, message: undefined }),
      },
    });
  });

  test("gives undefined for a path that does not start with /new/", () => {
    const paths = ["/new", "/NEW/ops", "/folder/ops", "/edit/ops"];
    const results = paths.map((path) => routeNewPage(path, pageOptions));
    expect(results).toStrictEqual(paths.map(() => ({ ok: true, value: undefined })));
  });

  test("gives undefined for a folder that findFolder does not find: unknown, other case, trailing slash, or a note path", () => {
    const paths = ["/new/nope", "/new/OPS", "/new/ops/", "/new/ops%2Fdeploy.md"];
    const results = paths.map((path) => routeNewPage(path, pageOptions));
    expect(results).toStrictEqual(paths.map(() => ({ ok: true, value: undefined })));
  });

  test("gives an error for an escape that does not decode, naming the whole request path", () => {
    const result = routeNewPage("/new/%E0%A4%A", pageOptions);
    expect(result).toStrictEqual({ ok: false, error: "cannot decode /new/%E0%A4%A" });
  });

  test("gives undefined, not an error, for a bad escape under another path", () => {
    const result = routeNewPage("/edit/%E0%A4%A", pageOptions);
    expect(result).toStrictEqual({ ok: true, value: undefined });
  });
});

describe("routeCreate contract", () => {
  test("step 1: a body without the token field gives 403 and create is not called", async () => {
    const fakes = formFakes({ create: right({ path: "ops/plan.md" }) });
    const result = await routeCreate(
      postNew("/new/ops", postedFields),
      createOptionsFor(fakes.create),
    );
    expect(result).toStrictEqual({ kind: "error", status: 403 });
    expect(fakes.creates).toStrictEqual([]);
  });

  test("step 1: a body missing name, description or body, or empty, gives 400 and create is not called", async () => {
    const fakes = formFakes({ create: right({ path: "ops/plan.md" }) });
    const bodies = [
      formBody({ description: "About it.", body: "Text\n", token }),
      formBody({ name: "Plan", body: "Text\n", token }),
      formBody({ name: "Plan", description: "About it.", token }),
      "",
    ];
    const results = await Promise.all(
      bodies.map((body) =>
        routeCreate({ requestPath: "/new/ops", body }, createOptionsFor(fakes.create)),
      ),
    );
    expect(results).toStrictEqual(bodies.map(() => ({ kind: "error", status: 400 })));
    expect(fakes.creates).toStrictEqual([]);
  });

  test("step 1: a missing name with no token gives 400, since the first absent field decides", async () => {
    const fakes = formFakes({ create: right({ path: "ops/plan.md" }) });
    const result = await routeCreate(
      postNew("/new/ops", { description: "About it.", body: "Text\n" }),
      createOptionsFor(fakes.create),
    );
    expect(result).toStrictEqual({ kind: "error", status: 400 });
    expect(fakes.creates).toStrictEqual([]);
  });

  test("step 2: an empty options.token gives 403 for every posted token, even an empty one", async () => {
    const fakes = formFakes({ create: right({ path: "ops/plan.md" }) });
    const options: RouteCreateOptions = { ...createOptionsFor(fakes.create), token: "" };
    const result = await routeCreate(postNew("/new/ops", { ...postedFields, token: "" }), options);
    expect(result).toStrictEqual({ kind: "error", status: 403 });
    expect(fakes.creates).toStrictEqual([]);
  });

  test("step 2: a posted token other than options.token gives 403, and the comparison is exact", async () => {
    const fakes = formFakes({ create: right({ path: "ops/plan.md" }) });
    const options = createOptionsFor(fakes.create);
    const postedTokens = ["", "Test-Token", "test-token ", "test-token-x"];
    const results = await Promise.all(
      postedTokens.map((posted) =>
        routeCreate(postNew("/new/ops", { ...postedFields, token: posted }), options),
      ),
    );
    expect(results).toStrictEqual(postedTokens.map(() => ({ kind: "error", status: 403 })));
    expect(fakes.creates).toStrictEqual([]);
  });

  test("step 3: a path not under /new/ gives 400 and create is not called", async () => {
    const fakes = formFakes({ create: right({ path: "ops/plan.md" }) });
    const paths = ["/new", "/NEW/ops", "/folder/ops", "/edit/ops"];
    const results = await Promise.all(
      paths.map((requestPath) =>
        routeCreate(
          postNew(requestPath, { ...postedFields, token }),
          createOptionsFor(fakes.create),
        ),
      ),
    );
    expect(results).toStrictEqual(paths.map(() => ({ kind: "error", status: 400 })));
    expect(fakes.creates).toStrictEqual([]);
  });

  test("step 3: a rest after /new/ that does not decode gives 400 and create is not called", async () => {
    const fakes = formFakes({ create: right({ path: "ops/plan.md" }) });
    const result = await routeCreate(
      postNew("/new/%E0%A4%A", { ...postedFields, token }),
      createOptionsFor(fakes.create),
    );
    expect(result).toStrictEqual({ kind: "error", status: 400 });
    expect(fakes.creates).toStrictEqual([]);
  });

  test("step 4: a folder that findFolder does not find gives 404 and create is not called", async () => {
    const fakes = formFakes({ create: right({ path: "ops/plan.md" }) });
    const paths = ["/new/nope", "/new/OPS", "/new/ops/", "/new/ops%2Fdeploy.md"];
    const results = await Promise.all(
      paths.map((requestPath) =>
        routeCreate(
          postNew(requestPath, { ...postedFields, token }),
          createOptionsFor(fakes.create),
        ),
      ),
    );
    expect(results).toStrictEqual(paths.map(() => ({ kind: "error", status: 404 })));
    expect(fakes.creates).toStrictEqual([]);
  });

  test("earlier checks win: a wrong token gives 403 before a bad path, an unknown folder or a bad escape", async () => {
    const fakes = formFakes({ create: right({ path: "ops/plan.md" }) });
    const requestPaths = ["/folder/ops", "/new/nope", "/new/%E0%A4%A"];
    const results = await Promise.all(
      requestPaths.map((requestPath) =>
        routeCreate(
          postNew(requestPath, { ...postedFields, token: "wrong" }),
          createOptionsFor(fakes.create),
        ),
      ),
    );
    expect(results).toStrictEqual(requestPaths.map(() => ({ kind: "error", status: 403 })));
    expect(fakes.creates).toStrictEqual([]);
  });

  test("earlier checks win: a refused body gives 400 before the token is compared", async () => {
    const fakes = formFakes({ create: right({ path: "ops/plan.md" }) });
    const result = await routeCreate(
      postNew("/new/ops", { description: "About it.", body: "Text\n", token: "wrong" }),
      createOptionsFor(fakes.create),
    );
    expect(result).toStrictEqual({ kind: "error", status: 400 });
    expect(fakes.creates).toStrictEqual([]);
  });

  test("created: create gets the folder path, name, description and body as posted, and the location is the note's encoded path", async () => {
    const fakes = formFakes({ create: right({ path: "ops/plan.md" }) });
    const result = await routeCreate(
      postNew("/new/ops", { ...postedFields, token }),
      createOptionsFor(fakes.create),
    );
    expect(result).toStrictEqual({ kind: "created", location: "/path/ops%2Fplan.md" });
    expect(fakes.creates).toStrictEqual([
      {
        folder: "ops",
        name: "Plan",
        description: "About it.",
        body: "Line one\nLine two\n",
        hooks: [],
      },
    ]);
  });

  test("created: the root is passed to create as the empty string", async () => {
    const fakes = formFakes({ create: right({ path: "top-note.md" }) });
    const result = await routeCreate(
      postNew("/new/", { ...postedFields, token }),
      createOptionsFor(fakes.create),
    );
    expect(result).toStrictEqual({ kind: "created", location: "/path/top-note.md" });
    expect(fakes.creates).toStrictEqual([
      {
        folder: "",
        name: "Plan",
        description: "About it.",
        body: "Line one\nLine two\n",
        hooks: [],
      },
    ]);
  });

  test("created: a folder path is passed to create decoded, and the location encodes the note path as one component", async () => {
    const fakes = formFakes({ create: right({ path: "my notes/a b.md" }) });
    const result = await routeCreate(
      postNew("/new/my%20notes", { ...postedFields, token }),
      createOptionsFor(fakes.create),
    );
    expect(result).toStrictEqual({ kind: "created", location: "/path/my%20notes%2Fa%20b.md" });
    expect(fakes.creates).toStrictEqual([
      {
        folder: "my notes",
        name: "Plan",
        description: "About it.",
        body: "Line one\nLine two\n",
        hooks: [],
      },
    ]);
  });

  test("created: empty name, description and body are passed to create as posted, not refused here", async () => {
    const fakes = formFakes({ create: right({ path: "ops/x.md" }) });
    const result = await routeCreate(
      postNew("/new/ops", { ...emptyFields, token }),
      createOptionsFor(fakes.create),
    );
    expect(result).toStrictEqual({ kind: "created", location: "/path/ops%2Fx.md" });
    expect(fakes.creates).toStrictEqual([
      { folder: "ops", name: "", description: "", body: "", hooks: [] },
    ]);
  });

  test("page: a create refusal gives 422 with the form holding the posted fields and the message", async () => {
    const fakes = formFakes({ create: left("name taken") });
    const result = await routeCreate(
      postNew("/new/ops", { ...postedFields, token }),
      createOptionsFor(fakes.create),
    );
    expect(result).toStrictEqual({
      kind: "page",
      status: 422,
      folder: folderAt("ops"),
      body: pageOf({ folderPath: "ops", fields: postedFields, message: "name taken" }),
    });
  });

  test("page: a create refusal in the root gives 422 with the label Notes and cancel to /", async () => {
    const fakes = formFakes({ create: left("name taken") });
    const result = await routeCreate(
      postNew("/new/", { ...postedFields, token }),
      createOptionsFor(fakes.create),
    );
    expect(result).toStrictEqual({
      kind: "page",
      status: 422,
      folder: folderAt(""),
      body: pageOf({ folderPath: "", fields: postedFields, message: "name taken" }),
    });
  });
});

interface HookRowOptions {
  checked: boolean;
}

const hookWhen: Record<string, string> = {
  "session-start": "new, cleared, compacted or resumed session",
  prompt: "every prompt",
  "subagent-start": "every subagent",
};

function hookRow(name: string, options: HookRowOptions): string {
  const tick = options.checked ? " checked" : "";
  return `<label><input type="checkbox" name="hooks" value="${name}"${tick}> ${name} <span class="hook-when">(${hookWhen[name]})</span></label>`;
}

const hookLegend = `<fieldset class="hook-choices"><legend>Hooks: add the note&#39;s whole text to the agent at</legend>`;

const newNoteOpsFormStart = `<form class="editor new-note" method="post" action="/new/ops"><input type="hidden" name="token" value="test-token">`;

describe("hook rules of the new-note form", () => {
  test("the empty new-note page for ops has no hook ticked", () => {
    const result = routeNewPage("/new/ops", pageOptions);
    expect(result).toStrictEqual({
      ok: true,
      value: {
        folder: folderAt("ops"),
        body:
          newNoteOpsFormStart +
          `<p><label>Name <input name="name" value="" required></label></p>` +
          `<p><label>Description <input name="description" value=""></label></p>` +
          hookLegend +
          hookRow("session-start", { checked: false }) +
          hookRow("prompt", { checked: false }) +
          hookRow("subagent-start", { checked: false }) +
          `</fieldset>` +
          `<textarea name="body" aria-label="Text of the new note" spellcheck="false">\n</textarea>` +
          `<p class="editor-actions"><button type="submit">Create</button> <a href="/folder/ops">Cancel</a></p></form>`,
      },
    });
  });

  test("a posted unknown hook with a valid token gives 400 and create is not called", async () => {
    const fakes = formFakes({ create: right({ path: "ops/plan.md" }) });
    const result = await routeCreate(
      {
        requestPath: "/new/ops",
        body: `${formBody({ ...postedFields, token })}&hooks=SessionStart`,
      },
      createOptionsFor(fakes.create),
    );
    expect(result).toStrictEqual({ kind: "error", status: 400 });
    expect(fakes.creates).toStrictEqual([]);
  });

  test("posted hooks in hookNames order reach create as posted", async () => {
    const fakes = formFakes({ create: right({ path: "ops/plan.md" }) });
    const result = await routeCreate(
      {
        requestPath: "/new/ops",
        body: `${formBody({ ...postedFields, token })}&hooks=session-start&hooks=prompt`,
      },
      createOptionsFor(fakes.create),
    );
    expect(result).toStrictEqual({ kind: "created", location: "/path/ops%2Fplan.md" });
    expect(fakes.creates).toStrictEqual([
      {
        folder: "ops",
        name: "Plan",
        description: "About it.",
        body: "Line one\nLine two\n",
        hooks: ["session-start", "prompt"],
      },
    ]);
  });

  test("posted hooks out of hookNames order reach create in hookNames order", async () => {
    const fakes = formFakes({ create: right({ path: "ops/plan.md" }) });
    const result = await routeCreate(
      {
        requestPath: "/new/ops",
        body: `${formBody({ ...postedFields, token })}&hooks=subagent-start&hooks=prompt&hooks=session-start`,
      },
      createOptionsFor(fakes.create),
    );
    expect(result).toStrictEqual({ kind: "created", location: "/path/ops%2Fplan.md" });
    expect(fakes.creates).toStrictEqual([
      {
        folder: "ops",
        name: "Plan",
        description: "About it.",
        body: "Line one\nLine two\n",
        hooks: ["session-start", "prompt", "subagent-start"],
      },
    ]);
  });

  test("a refused create gives 422 with the posted hooks still ticked, in hookNames order", async () => {
    const fakes = formFakes({ create: left("name taken") });
    const result = await routeCreate(
      {
        requestPath: "/new/ops",
        body: `${formBody({ ...postedFields, token })}&hooks=subagent-start&hooks=session-start`,
      },
      createOptionsFor(fakes.create),
    );
    expect(result).toStrictEqual({
      kind: "page",
      status: 422,
      folder: folderAt("ops"),
      body:
        `<p class="error" role="alert">name taken</p>\n` +
        newNoteOpsFormStart +
        `<p><label>Name <input name="name" value="Plan" required></label></p>` +
        `<p><label>Description <input name="description" value="About it."></label></p>` +
        hookLegend +
        hookRow("session-start", { checked: true }) +
        hookRow("prompt", { checked: false }) +
        hookRow("subagent-start", { checked: true }) +
        `</fieldset>` +
        `<textarea name="body" aria-label="Text of the new note" spellcheck="false">\nLine one\nLine two\n</textarea>` +
        `<p class="editor-actions"><button type="submit">Create</button> <a href="/folder/ops">Cancel</a></p></form>`,
    });
  });
});
