# Make a release

A release is a version of the npm package `zambil`, and a git tag of the form `vX.Y.Z`, for example `v0.1.0`, on the commit of `main` that it comes from. Only the maintainer makes a release.

The version comes from `apps/cli/package.json`. `zambil --version` prints it.

## Bump files

[bumpy](https://bumpy.varlock.dev) sets the version and writes `apps/cli/CHANGELOG.md` from bump files. A bump file is a Markdown file in `.bumpy/`. Each pull request that changes what a user gets adds one, for example `.bumpy/trigger-notes.md`:

```markdown
---
"zambil": minor
---

A note can list `triggers`: prompts that the note is for.
```

- The name is always `zambil`, also for a change in `packages/`. bumpy ignores other names without a message, so `scripts/bump-files.test.ts` fails on them.
- Pick `major` for a change that breaks notes or the setup, `minor` for a new feature, and `patch` for fixes only. The text is the line in the changelog.
- You can also run `pnpm exec bumpy add`.

CI runs `bumpy check` on each pull request. It fails if the pull request changes `apps/cli` or the `src` of a package and has no bump file. If the change needs no release, run `pnpm exec bumpy add --empty`.

## Before the release

`pnpm exec bumpy status` shows the next version and its changes.

1. Create a branch from the newest `main`.
2. Run `pnpm exec bumpy version`. It sets `"version"` in `apps/cli/package.json`, adds the section of that version to `apps/cli/CHANGELOG.md`, and deletes the bump files.
3. Run `pnpm run fix`, and commit the changes.
4. Merge them into `main` with a pull request. This merge publishes the release.

## Publish and tag

`.github/workflows/release.yml` runs on each push to `main`. If npm does not have the version in `apps/cli/package.json`, the workflow does these steps:

1. It runs `pnpm run ready` and `node scripts/install-smoke.ts`.
2. It packs the package with `pnpm`. pnpm replaces `catalog:` and `workspace:*` in `package.json` with versions, and it builds the bundle first.
3. It publishes the packed file with `npm`.
4. It creates the tag `vX.Y.Z` and the GitHub release.

If a job fails because of a passing problem, such as a network error, use "Re-run failed jobs" on the run. If the code or the workflow needs a fix, merge the fix into `main`. That push publishes the version, if npm does not have it yet. You cannot publish the same version twice.

The workflow uses [trusted publishing](https://docs.npmjs.com/trusted-publishers): GitHub proves to npm which workflow runs, so there is no npm token. npm then adds a [provenance](https://docs.npmjs.com/generating-provenance-statements) statement, which links the package to its commit and workflow run.

### Set up the trusted publisher

Do this once. On npmjs.com, open the settings of the package `zambil`, and add a trusted publisher for GitHub Actions:

| Field                | Value                 |
| -------------------- | --------------------- |
| Organization or user | `AndersCan`           |
| Repository           | `zambil`              |
| Workflow filename    | `release.yml`         |
| Environment name     | Leave it empty.       |
| Allowed actions      | Select `npm publish`. |

npm does not check these values until a publish. A new trusted publisher expires if it has no successful publish within 2 days, so add it shortly before a release.

## After the release

Install the release into an empty folder, and run the `zambil` of that install. Read the version from the checkout first, so the check follows each release:

```sh
version=$(node -p "require('./apps/cli/package.json').version")
prefix=$(mktemp -d)
cd "$prefix" && ONNXRUNTIME_NODE_INSTALL=skip npm install -g --prefix "$prefix" "zambil@$version"
"$prefix/bin/zambil" --version
```

Run the first line from the repository root. Make sure that the last command prints `zambil` followed by that version, for example `zambil 0.2.0`.
