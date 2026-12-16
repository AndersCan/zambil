import { describe, expect, test } from "vite-plus/test";
import { agentWording, listNotes } from "./agent-wording.ts";

const root = "/notes/shop";

describe("agentWording", () => {
  test("keeps --repo in the load commands when a bare command would read another repo", () => {
    const wording = agentWording({ root, bareReadsRepo: false });
    expect({
      load: wording.loadCommand("deploy"),
      openNote: wording.openNote("deploy"),
      openExpired: wording.openExpired("today"),
    }).toEqual({
      load: `zambil load deploy --repo ${root}`,
      openNote: `To read [[deploy]], run \`zambil load deploy --repo ${root}\`.`,
      openExpired: `To read [[today]] anyway, run \`zambil load today --repo ${root} --expired\`.`,
    });
  });

  test("leaves --repo out of the load commands when a bare command reads the same repo", () => {
    const wording = agentWording({ root, bareReadsRepo: true });
    expect({
      load: wording.loadCommand("deploy"),
      openNote: wording.openNote("deploy"),
      openExpired: wording.openExpired("today"),
    }).toEqual({
      load: "zambil load deploy",
      openNote: "To read [[deploy]], run `zambil load deploy`.",
      openExpired: "To read [[today]] anyway, run `zambil load today --expired`.",
    });
  });

  test("quotes a name with a space in the load command with or without --repo", () => {
    expect(agentWording({ root, bareReadsRepo: true }).loadCommand("check deploy")).toBe(
      "zambil load 'check deploy'",
    );
    expect(agentWording({ root }).loadCommand("check deploy")).toBe(
      `zambil load 'check deploy' --repo ${root}`,
    );
  });

  test("defaults to keeping --repo when bareReadsRepo is not given", () => {
    expect(agentWording({ root }).loadCommand("deploy")).toBe(`zambil load deploy --repo ${root}`);
  });
});

describe("listNotes", () => {
  test("names the list command with --repo, or without it when a bare command reads the repo", () => {
    expect({
      kept: listNotes({ root }),
      bare: listNotes({ root, bareReadsRepo: true }),
    }).toEqual({
      kept: `To find a note by a part of its name, run \`zambil list <part of the name> --repo ${root}\`.`,
      bare: "To find a note by a part of its name, run `zambil list <part of the name>`.",
    });
  });
});
