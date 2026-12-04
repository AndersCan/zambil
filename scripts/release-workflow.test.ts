import { expect, test } from "vite-plus/test";
import { readFileSync } from "node:fs";

const workflow = readFileSync(new URL("../.github/workflows/release.yml", import.meta.url), "utf8");

/** The text of the job `tag`: its lines up to the next job or the end of the file. */
function tagJob(text: string): string {
  const start = text.indexOf("\n  tag:\n");
  if (start === -1) return "";
  const rest = text.slice(start + 1);
  const next = rest.slice(1).search(/\n  [a-z-]+:\n/);
  return next === -1 ? rest : rest.slice(0, next + 1);
}

const job = tagJob(workflow);

test("the tag job runs after a publish, and also when npm already has the version", () => {
  // A failed plan, pack or publish must not tag. A skipped publish (npm has the version) must.
  const gate = /^ {4}if: (?<expression>.+)$/m.exec(job)?.groups?.expression ?? "";
  expect({ gate }).toEqual({
    gate: "always() && needs.plan.result == 'success' && (needs.publish.result == 'success' || needs.plan.outputs.publish == 'false')",
  });
});

test("the tag job creates the release only when it does not exist yet", () => {
  const run = job.slice(job.indexOf("run:"));
  const guard = /^ {10}gh release view "v\$VERSION".*&& exit 0$/m.exec(run)?.[0] ?? "";
  const create = /^ {10}gh release create "v\$VERSION"/m.exec(run)?.[0] ?? "";
  expect({ guarded: guard !== "", created: create !== "" }).toEqual({
    guarded: true,
    created: true,
  });
  expect(run.indexOf(guard)).toBeLessThan(run.indexOf(create));
});

test("the tag job targets the commit that first set the version, not the push that runs it", () => {
  const run = job.slice(job.indexOf("run:"));
  const target = /--target "(?<target>[^"]+)"/.exec(run)?.groups?.target ?? "";
  const finder =
    /^ {10}commit=\$\(git log .*apps\/cli\/package\.json \| tail -1\)$/m.exec(run)?.[0] ?? "";
  expect({
    fullHistory: /^ {6}- name: Checkout repository$/m.test(job) && job.includes("fetch-depth: 0"),
    finder: finder !== "",
    target,
  }).toEqual({
    fullHistory: true,
    finder: true,
    target: "$commit",
  });
});
