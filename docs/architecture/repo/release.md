# How boxxy ships

boxxy ships as `@boxxy/*` packages on npm, every one at the same version. A deployment in another
repo never builds from this repo: it installs the packages at one version. CI publishes each version
from the commit its release tag names, with npm provenance. A normal release needs no step from a
maintainer. Read this doc before you change the release workflows or a package's manifest, or when
you upgrade a deployment.

For the maintainer's steps, read the [releasing runbook](../../runbooks/releasing.md). For the
repo's tooling, read [Tech stack](./tech-stack.md).

## How a release publishes

```mermaid
flowchart LR
  land[releasable commit on main] --> pr[release pull request]
  pr -->|merged by the release job| run[the merge's main run]
  run --> build[pack]
  build --> tag[release job tags every package]
  tag --> npm[npm publish with OIDC]
```

1. A releasable commit lands on `main`, and the release job of `main.yml` calls zgeoff/tools'
   release-please workflow, which opens or updates one release pull request with the version bumps
   and changelogs. The job then merges that pull request once its checks pass. When a check fails or
   GitHub can't merge it, the job leaves it open. When the checks outlast the job's wait, the job
   turns on GitHub's auto-merge if the `main` ruleset requires every check still running, and leaves
   the pull request open if not. The next push to `main` tries an open one again, or a maintainer
   [merges it](../../runbooks/releasing.md#merge-a-release-pull-request).
2. The `main.yml` run of that merge's push runs the checks. With no credential, it packs every
   package. The pack refuses a tarball that would break on install ([The packages](#the-packages)).
3. Once every one of those jobs passes, the release job tags every package as
   `@boxxy/<folder>@<version>` on the merge commit, and release-please creates a GitHub release for
   each tag.
4. The publish job calls zgeoff/tools' `npm-publish.yml`, which runs `npm publish` on each tarball
   that npm lacks, with the job's OIDC token, in the `release` environment. It publishes a version
   only when a tag that names it points at the run's commit, because npm provenance records that
   commit as the source. The repo holds no npm token.

A release ships only from the run of the commit it tags, because each tarball holds that run's code.
Push runs never cancel, so a release never stops halfway. GitHub keeps one waiting push run, though,
and a newer push replaces it. When that happens to the merge's run, the newer run tags the merge
commit, an ancestor of its own commit, and its publish job warns and ships nothing. No workflow in
this repo ships such a release, and the next release ships its changes
([the runbook](../../runbooks/releasing.md#a-release-that-a-later-run-tagged)).

When the publish fails after the tags exist, such as during an npm outage, a maintainer reruns the
failed jobs of that run. The rerun skips each version npm already holds
([the runbook](../../runbooks/releasing.md#recover-a-release-that-failed-to-publish)).

## The packages

Every package folder under `apps/`, `modules/`, `adapters/`, `libs/` and `packages/` publishes as
`@boxxy/<folder>`, unless its `package.json` sets `"private": true`. A plug-in under `plugins/`
doesn't publish: the pack skips the folder, the release config lists no plug-in, and each plug-in
sets `"private": true`. To publish one, add `plugins` to the folders the pack script and
`release-please-config.test.ts` read, then follow
[The first publish of a new name](#the-first-publish-of-a-new-name). A published package ships its
source with no bundler, so every `@boxxy/*` package it imports must be on npm too. Keep a package
private only until its first release, and import it from no published package while it is private.
Each package ships its TypeScript source, its declarations in `dist/`, its README and the license,
with `publishConfig.access` set to `public`.

The pack job refuses a package whose tarball would break on install. It packs each package, reads
the file list, and fails the run before the release job when an `exports` target has no packed file,
or when a packed `src` file imports a bare name that no `dependencies`, `peerDependencies` or
`optionalDependencies` field lists (`bun`, `node:` and `bun:` modules count as listed).

A package's `src/test-utils/` ships with it, so its users can call its test helpers in their own
tests. When a helper imports a package only those users need, the package lists it twice: as an
optional peer, so a user installs it only to use the helper, and as a dev dependency, so the
workspace has it for the package's own tests. When the optional peer is another `@boxxy/*` package,
its range is `workspace:*`, and `bun pm pack` writes the release's exact version in its place.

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
plugin's `components`. `release-please-config.test.ts` fails while any public package folder lacks
either. To release a private package, remove its `"private": true` in the same pull request. Before
1.0, a breaking change raises the minor version and any other releasable change raises the patch.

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
to match. To upgrade the deployment, read the `latest` version of any `@boxxy/*` package on npm and
move every `@boxxy/*` line to it in one change. One read is enough, because every package of a
release shares the version.
