# Make a release

A release is a version of the npm package `zambil`, and a git tag of the form `vX.Y.Z`, for example `v0.1.0`, on the commit of `main` that it comes from. Only the maintainer makes a release.

The version comes from `apps/cli/package.json`. `zambil --version` prints it.

## Before the release

1. Pick the version. Raise the first number for a change that breaks notes or the setup, the second for a new feature, and the third for fixes only.
2. In `CHANGELOG.md`, rename `## Unreleased` to the version and the date, for example `## 0.1.0 - 2026-11-28`. Above it, add an empty `## Unreleased` section.
3. Set `"version"` in `apps/cli/package.json` to the same version, for example `"0.1.0"`. If `CHANGELOG.md` has no section for that version, `scripts/changelog.test.ts` fails.
4. Merge these two changes into `main` with a pull request. This merge publishes the release.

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

Install the release into an empty folder, and run the `zambil` of that install:

```sh
prefix=$(mktemp -d)
cd "$prefix" && ONNXRUNTIME_NODE_INSTALL=skip npm install -g --prefix "$prefix" zambil@0.1.0
"$prefix/bin/zambil" --version
```

Make sure that the last command prints `zambil 0.1.0`.
