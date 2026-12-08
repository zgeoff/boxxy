# How boxxy ships

boxxy ships as `@boxxy/*` packages on npm, every one at the same version, plus a compiled CLI on
GitHub. A deployment in another repo never builds from this repo: it installs the packages at one
version, downloads the CLI from the CLI's GitHub release, and builds its images from those. CI
publishes each version from the commit its release tag names, with npm provenance. A normal release
needs no step from a maintainer. Read this doc before you change the release workflows or a
package's manifest, or when you upgrade a deployment.

For the maintainer's steps, read the [releasing runbook](../../runbooks/releasing.md). For the
repo's tooling, read [Tech stack](./tech-stack.md), and for the shared terms, the
[overview](../overview.md#terms).

## How a release publishes

```mermaid
flowchart LR
  land[releasable commit on main] --> pr[release pull request]
  pr -->|merged by the release job| run[the merge's main run]
  run --> build[pack and CLI build]
  build --> tag[release job tags every package]
  tag --> npm[npm publish with OIDC]
  tag --> assets[CLI release assets]
```

1. A releasable commit lands on `main`, and the release job of `main.yml` calls zgeoff/tools'
   release-please workflow, which opens or updates one release pull request with the version bumps
   and changelogs. The job then merges that pull request once its checks pass. When a check fails or
   GitHub can't merge it, the job leaves it open. When the checks outlast the job's wait, the job
   turns on GitHub's auto-merge if the `main` ruleset requires every check still running, and leaves
   the pull request open if not. The next push to `main` tries an open one again, or a maintainer
   [merges it](../../runbooks/releasing.md#merge-a-release-pull-request).
2. The `main.yml` run of that merge's push runs the checks. With no credential, it packs every
   package and builds the [CLI release assets](#the-cli-release-assets). The pack refuses a tarball
   that would break on install, as [The packages](#the-packages) says.
3. Once every one of those jobs passes, the release job tags every package as
   `@boxxy/<package>@<version>` on the merge commit, and release-please creates a GitHub release for
   each tag.
4. The publish job calls zgeoff/tools' `npm-publish.yml`, which runs `npm publish` on each tarball
   that npm lacks, with the job's OIDC token, in the `release` environment. It publishes a version
   only when a tag that names it points at the run's commit, because npm provenance records that
   commit as the source. The repo holds no npm token.
5. The release-assets job calls zgeoff/tools' `release-assets.yml`, which attaches the CLI assets to
   the release of the `@boxxy/cli` tag at the run's commit, and attests them.

A release ships only from the run of the commit it tags, because each tarball and each CLI file
holds that run's code. Push runs never cancel, so a release never stops halfway. GitHub keeps one
waiting push run, though, and a newer push replaces it. When that happens to the merge's run, the
newer run tags the merge commit, an ancestor of its own commit, and its publish job and
release-assets job warn and ship nothing. No workflow in this repo ships such a release, and the
next release ships its changes
([the runbook](../../runbooks/releasing.md#a-release-that-a-later-run-tagged)).

When the publish fails after the tags exist, such as during an npm outage, a maintainer reruns the
failed jobs of that run. The rerun skips each version npm already holds
([the runbook](../../runbooks/releasing.md#recover-a-release-that-failed-to-publish)). A release
gets all its CLI files or the main run goes red, and the fix is to ship the next release
([the runbook](../../runbooks/releasing.md#a-release-without-its-cli-files)).

## The packages

Every package folder under `apps/`, `modules/`, `adapters/`, `libs/` and `packages/` publishes as
`@boxxy/<folder>`, unless its `package.json` sets `"private": true`. A published package ships its
source with no bundler, so every `@boxxy/*` package it imports must be on npm too. boxxy therefore
keeps no private package, and the contract the server and CLI share is a published lib. Each package
ships its TypeScript source, its declarations in `dist/`, its README and the license, with
`publishConfig.access` set to `public`.

| A deployment builds  | It installs                                                                  |
| -------------------- | ---------------------------------------------------------------------------- |
| the server image     | `@boxxy/server`, and each `@boxxy/*` package the server depends on           |
| the pepys deployment | `@boxxy/pepys` and its dependency `@boxxy/model`                             |
| the agent image      | no package: the files on the [CLI's GitHub release](#the-cli-release-assets) |

`@boxxy/pepys` is the code a pepys deployment loads to build boxxy's tables
([facts and pepys](../interfaces/facts-and-pepys.md#boxxys-plug-in-in-pepys)). It takes `@pepys/kit`
and `zod` as required peer dependencies, so it uses the deployment's own copy of each, and its other
`@pepys/*` peers are optional, because only its test helpers import them. Each `@pepys/*` peer range
is a caret range on the pepys minor version boxxy builds against, so a deployment can take any patch
of it. Inside this repo, the root catalog pins every `@pepys/*` package to one exact version.

The pack job refuses a package whose tarball would break on install. It packs each package, reads
the file list, and fails the run before the release job when an `exports` target has no packed file,
or when a packed `src` file imports a bare name that no `dependencies`, `peerDependencies` or
`optionalDependencies` field lists (`bun`, `node:` and `bun:` modules count as listed).

A package's `src/test-utils/` ships with it, so its users can call its test helpers in their own
tests. When a helper imports a package only those users need, the package lists it twice: as an
optional peer, so a user installs it only to use the helper, and as a dev dependency, so the
workspace has it for the package's own tests. `@boxxy/pepys`, for example, lists the pepys test and
ingest packages that way. When the optional peer is another `@boxxy/*` package, its range is
`workspace:*`, and `bun pm pack` writes the release's exact version in its place.

## The CLI release assets

An agent image runs no package manager: its build downloads pinned files and checks their SHA-256.
So each release attaches three files to the GitHub release of its `@boxxy/cli@<version>` tag:

| Asset                      | What it holds                                                                                         |
| -------------------------- | ----------------------------------------------------------------------------------------------------- |
| `boxxy-linux-x64`          | the CLI, compiled by Bun into one Linux binary that carries its own runtime                           |
| `boxxy-hook-plugin.tar.gz` | the [hook plug-in](../interfaces/cli-and-hooks.md#the-hook-plug-in), under one folder, `hook-plugin/` |
| `SHA256SUMS`               | one `sha256sum` line for each of the other two                                                        |

The deployment's image build installs the binary as `boxxy` on the `PATH`, because the hooks call
`boxxy`. A deployment's maintainer checks a version's files like this, then pins each checksum in
the agent image's Dockerfile:

```bash
gh release download '@boxxy/cli@<version>' --repo zgeoff/boxxy -p boxxy-linux-x64 -p boxxy-hook-plugin.tar.gz -p SHA256SUMS
sha256sum -c SHA256SUMS
```

The cli-assets job of `main.yml` builds the files from the run's commit, with the pinned Bun and the
frozen lockfile, and holds no credential. It runs the binary to check that it starts, prints its
version and usage, and refuses a hook call with no server URL, then checks the files against
`SHA256SUMS`. The release-assets job attaches the files that job stored, and never builds them
again.

The release-assets job never replaces a file a release holds, because an image may already pin its
checksum, and Bun doesn't promise the same bytes from two compiles of one commit. It uploads each
file the release lacks, then `SHA256SUMS` last, so a release that lists `SHA256SUMS` holds the whole
set. A release either gets all its files or the main run goes red, and the fix is to ship the next
release.

## One version for every package

`release-please-config.json` puts every package in one `linked-versions` group, `boxxy`. When a
release holds a change to any package, every package in the group gets the highest version among
them, including packages with no change. Each package still gets its own tag,
`@boxxy/<folder>@<version>`, and every tag of a release sits on the same merge commit.

The config's plugins run `node-workspace` first, then `linked-versions`, the order release-please
needs to link versions in a workspace. `linked-versions` must merge the packages' changes into the
one release pull request, because it needs every package at once to give them one version. So
`node-workspace` runs with `"merge": false` and only updates the `@boxxy/*` dependency ranges.

To add a package, add its entry under `packages` and its component name to the `linked-versions`
plugin's `components`. `release-please-config.test.ts` fails while any package folder lacks either.
Before 1.0, a breaking change raises the minor version and any other releasable change raises the
patch.

## The first publish of a new name

CI publishes through npm trusted publishing, with no npm token. npm accepts a trusted publisher only
on a package that already exists, and expires one that no publish uses within a set time of adding
it. So a new name needs a placeholder published by hand, and the trusted publisher goes on only just
before the release that publishes the package
([the runbook](../../runbooks/releasing.md#publish-a-new-package) gives the deadline and commands):

1. A maintainer with two-factor authentication on the `@boxxy` npm org publishes version `0.0.1`
   from their own machine. The placeholder holds only a `package.json` with the name, license and
   `repository`, a README marking it as a placeholder, and the license file. The maintainer builds
   it outside the repo's package folders, so it can reserve a name before the code is on `main`.
2. Just before the pull request that adds the package to `release-please-config.json` merges, the
   maintainer adds a trusted publisher that lists this repo, `main.yml` and the `release`
   environment. The release job merges the release pull request without waiting for a maintainer, so
   the trusted publisher must be on first.
3. The release publishes the first real version from CI, with provenance. It is above `0.0.1`,
   because `initial-version` is `0.1.0` and the group version is at least that.

## What a deployment pins

A deployment pins every `@boxxy/*` line of its `package.json` to one exact version, and its lockfile
to match, and its agent image pins that version's CLI assets by checksum. To upgrade the deployment,
read the `latest` version of `@boxxy/server` on npm and move every `@boxxy/*` line to it in one
change. One read is enough, because every package of a release shares the version.

The deployment also pins `@pepys/kit` inside the peer range of `@boxxy/pepys`. boxxy moves to a new
pepys minor version in one release, which moves the catalog's `@pepys/*` lines, the peer ranges of
`@boxxy/pepys` and its generated glue together; `bun run glue` in `packages/pepys` rewrites the
glue. Then move the deployment's `@boxxy/*` and `@pepys/kit` pins together, to that release.
