import { buildNoteTree, findFolder, type PlacedNote } from "../nav/note-tree.ts";
import { describe, expect, test } from "vite-plus/test";
import { folderPath, newNotePath } from "../server/route-notes.ts";
import { left, right } from "@zambil/core/either";
import { routeCreate, routeNewPage } from "./route-create.ts";
import type { CreateNoteText } from "../server/host-types.ts";
import { formFakes } from "../server/form-fakes.ts";
import { newNotePage } from "./new-note-form.ts";

const token = "run-token";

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

const tree = buildNoteTree([placed("top.md"), placed("ops/deploy.md"), placed("ops/inner/x.md")]);

function bodyOf(text: string): string {
  const params = new URLSearchParams();
  params.append("name", "Plan");
  params.append("description", "About it.");
  params.append("body", text);
  params.append("token", token);
  return params.toString();
}

function rejectingCreate(): Promise<never> {
  return Promise.reject(new Error("disk full"));
}

describe("routeNewPage", () => {
  test("uses the run's token in the page, not one from the request", () => {
    const result = routeNewPage("/new/ops", { tree, token: "other" });
    expect(result).toStrictEqual({
      ok: true,
      value: {
        folder: findFolder(tree, { path: "ops" }),
        body: newNotePage(
          { name: "", description: "", body: "", hooks: [] },
          {
            action: newNotePath("ops"),
            cancelHref: folderPath("ops"),
            token: "other",
            message: undefined,
          },
        ),
      },
    });
  });

  test("labels a nested folder with its full repo-relative path", () => {
    const result = routeNewPage("/new/ops%2Finner", { tree, token });
    expect(result).toStrictEqual({
      ok: true,
      value: {
        folder: findFolder(tree, { path: "ops/inner" }),
        body: newNotePage(
          { name: "", description: "", body: "", hooks: [] },
          {
            action: newNotePath("ops/inner"),
            cancelHref: folderPath("ops/inner"),
            token,
            message: undefined,
          },
        ),
      },
    });
  });
});

describe("routeCreate", () => {
  test("a rejected create rejects routeCreate with the same reason", async () => {
    const create: CreateNoteText = rejectingCreate;
    await expect(
      routeCreate({ requestPath: "/new/ops", body: bodyOf("Text\n") }, { tree, token, create }),
    ).rejects.toThrow("disk full");
  });

  test("a create refusal shows the form with the refusal and the posted fields", async () => {
    const fakes = formFakes({ create: left("name taken") });
    const result = await routeCreate(
      { requestPath: "/new/ops", body: bodyOf("Text\n") },
      { tree, token, create: fakes.create },
    );
    expect(result).toStrictEqual({
      kind: "page",
      status: 422,
      folder: findFolder(tree, { path: "ops" }),
      body: newNotePage(
        { name: "Plan", description: "About it.", body: "Text\n", hooks: [] },
        {
          action: newNotePath("ops"),
          cancelHref: folderPath("ops"),
          token,
          message: "name taken",
        },
      ),
    });
  });

  test("a successful create passes the folder path of a nested folder", async () => {
    const fakes = formFakes({ create: right({ path: "ops/inner/y.md" }) });
    const result = await routeCreate(
      { requestPath: "/new/ops%2Finner", body: bodyOf("Text\n") },
      { tree, token, create: fakes.create },
    );
    expect(result).toStrictEqual({ kind: "created", location: "/path/ops%2Finner%2Fy.md" });
    expect(fakes.creates).toStrictEqual([
      { folder: "ops/inner", name: "Plan", description: "About it.", body: "Text\n", hooks: [] },
    ]);
  });

  test("a create with a hook hint goes to the note page with the hint after saved=1", async () => {
    const hint = "zambil install claude-code\n";
    const fakes = formFakes({ create: right({ path: "top2.md", hint }) });
    const result = await routeCreate(
      { requestPath: "/new/", body: bodyOf("Text\n") },
      { tree, token, create: fakes.create },
    );
    expect(result).toStrictEqual({
      kind: "created",
      location: `/path/top2.md?saved=1&hint=${encodeURIComponent(hint)}`,
    });
  });

  test("a body with CRLF line ends is passed to create with LF", async () => {
    const fakes = formFakes({ create: right({ path: "top2.md" }) });
    const result = await routeCreate(
      { requestPath: "/new/", body: bodyOf("a\r\nb\r\n") },
      { tree, token, create: fakes.create },
    );
    expect(result).toStrictEqual({ kind: "created", location: "/path/top2.md" });
    expect(fakes.creates).toStrictEqual([
      { folder: "", name: "Plan", description: "About it.", body: "a\nb\n", hooks: [] },
    ]);
  });
});
