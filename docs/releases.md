# Make a release

A release is a version of the npm package `zambil`, and a git tag of the form `vX.Y.Z`, for example `v0.1.0`, on the commit of `main` that it comes from. Only the maintainer makes a release.

The version comes from `apps/cli/package.json`. `zambil --version` prints it.

## Before the release

1. Pick the version. Raise the first number for a change that breaks notes or the setup, the second for a new feature, and the third for fixes only.
2. In `CHANGELOG.md`, rename `## Unreleased` to the version and the date, for example `## 0.1.0 - 2026-11-28`. Above it, add an empty `## Unreleased` section.
3. Set `"version"` in `apps/cli/package.json` to the same version, for example `"0.1.0"`. If `CHANGELOG.md` has no section for that version, `scripts/changelog.test.ts` fails.
4. Merge these two changes into `main` with a pull request. Wait until CI passes on `main`.

## Publish and tag

Run these commands in a clone of `AndersCan/zambil` that is on the newest commit of `main`, with `npm login` done. The `node` line must print the version of the release, here `0.1.0`:

```sh
git switch main && git pull --ff-only
pnpm install --frozen-lockfile
node -p 'require("./apps/cli/package.json").version'
node scripts/install-smoke.ts
pnpm --filter zambil publish --access public
git tag -a v0.1.0 -m "zambil 0.1.0"
git push origin v0.1.0
gh release create v0.1.0 --title "zambil 0.1.0" --notes "See the 0.1.0 section of CHANGELOG.md."
```

Publish with `pnpm`, not with `npm`. pnpm replaces `catalog:` and `workspace:*` in `package.json` with versions, and it builds the bundle first. You cannot publish the same version twice.

## After the release

Install the release into an empty folder, and run the `zambil` of that install:

```sh
prefix=$(mktemp -d)
cd "$prefix" && ONNXRUNTIME_NODE_INSTALL=skip npm install -g --prefix "$prefix" zambil@0.1.0
"$prefix/bin/zambil" --version
```

Make sure that the last command prints `zambil 0.1.0`.
