# Releasing

A maintainer does four parts of a release by hand: the one-time setup, the first publish of a
package that is new to npm, the merge of a release pull request that the release job left open, and
the recovery of a release that failed. CI does the rest.

CI releases every `@boxxy/*` package to npm at one shared version, as
[How boxxy ships](../architecture/repo/release.md) describes:

1. A commit lands on `main` that release-please counts as releasable, such as a `feat` or a `fix`.
   The release job in `.github/workflows/main.yml` runs release-please, which opens one release pull
   request. That pull request sets every package to the same new version, and adds a changelog entry
   for each package.
2. The release job merges the release pull request once its checks pass. When a check fails or
   GitHub can't merge the pull request, the job leaves it open, and the next push to `main` tries
   again. When the checks run past 15 minutes, the job turns on GitHub's auto-merge if the `main`
   ruleset requires every check still running, and leaves the pull request open if not. To merge it
   yourself, follow [Merge a release pull request](#merge-a-release-pull-request).
3. The merge starts a run of the `Main` workflow, `main.yml`. Once its checks, its pack and its CLI
   build pass, it creates a tag for each released package, `@boxxy/<folder>@<version>`. Every tag of
   one release sits on the same merge commit.
4. The same run publishes each released package with npm provenance, and attaches the CLI's files to
   the `@boxxy/cli@<version>` release.

`<folder>` is the package's folder name, such as `model`. `<path>` is the folder's path from the
repo root, such as `libs/model`.

## One-time setup

npm sets up trusted publishing only for a package that exists on the registry. So publish each
package by hand first, then turn CI releases on.

**CAUTION:** Finish steps 5 and 6 within 2 days of adding the first trusted publisher in step 4. npm
expires a trusted publisher that no publish uses in its first 2 days.

1. Do steps 1 to 4 of [Publish a new package](#publish-a-new-package) for every package. Expect
   `npm view @boxxy/<folder> version` to print the placeholder version for each package.
2. Take the client ID and the private key of the release GitHub App, which the release jobs of the
   other zgeoff repos use. GitHub runs CI on a pull request that this App opens, and on none that
   the default workflow token opens. Set the client ID as the `RELEASE_APP_ID` repo variable, and
   the private key as the `RELEASE_APP_PRIVATE_KEY` secret. Expect
   `gh variable list --repo zgeoff/boxxy` to list `RELEASE_APP_ID`.
3. In the repo's Settings, open Actions, then General, and check "Allow GitHub Actions to create and
   approve pull requests". Expect the box to stay checked after you save.
4. Do step 5 of [Publish a new package](#publish-a-new-package) for every package. Expect each
   package's npm access page to list a trusted publisher.
5. Turn the release job on:

   ```bash
   gh variable set RELEASE_ENABLED --repo zgeoff/boxxy --body true
   ```

   Expect `gh variable list --repo zgeoff/boxxy` to show `RELEASE_ENABLED` with the value `true`.

6. Merge a `feat` or `fix` commit to `main`. Expect the release job to open a release pull request
   that sets every package to one version, `<version>`, and to merge it once its checks pass. Expect
   `npm view @boxxy/<folder>@<version> version` to print `<version>` for each package, which CI
   published through each trusted publisher.

## Publish a new package

Publish a new name once from your own machine, as a placeholder at version `0.0.1` with no code. CI
publishes every real version, starting with the next release. For the reason, read
[How boxxy ships](../architecture/repo/release.md#the-first-publish-of-a-new-name). Run the checks
and the publish with the `npm-first-publish` script of the
[npm-publish skill](https://github.com/zgeoff/skills/tree/main/skills/npm-publish).

1. Add the package to `release-please-config.json`. Give it an entry under `packages` at its
   `<path>`, with `@boxxy/<folder>` as its `component` and `0.1.0` as its `initial-version`. Add
   `@boxxy/<folder>` to the `components` of the `linked-versions` group. Expect
   `bun test release-please-config.test.ts` to pass.
2. Make a placeholder folder outside the repo's package folders, such as
   `/tmp/boxxy-placeholders/<folder>`. Give it a `package.json` with the name `@boxxy/<folder>`, the
   version `0.0.1`, the license `MIT`, the `repository` field of the package's real `package.json`,
   and `"publishConfig": { "access": "public" }`. Add a `README.md` that says the version is a
   placeholder, and a copy of `LICENSE`.
3. From the repo root, run the check:

   ```bash
   npm-first-publish check <placeholder folder>... main.yml --env release
   ```

   Expect `npm accepts the dry run` for each placeholder, then `plan saved`.

4. In your own terminal, run the publish. npm asks you to log in and approve with two-factor
   authentication:

   ```bash
   npm-first-publish
   ```

   Expect `published @boxxy/<folder>@0.0.1` for each placeholder.

5. **CAUTION:** Do this step only when the pull request that holds step 1 is ready to merge with a
   `feat` or `fix` commit, so that its merge starts a release. npm expires a trusted publisher that
   no publish uses in its first 2 days.

   Add the trusted publisher of each new package:

   ```bash
   npm-first-publish trust <path>... main.yml --env release
   ```

   Expect `trusted publishing on` for each package.

6. Merge the pull request that holds step 1. Expect the release job to open a release pull request
   and merge it once its checks pass. Expect `npm view @boxxy/<folder>@<version> version` to print
   the release's `<version>`.

## Merge a release pull request

The release job merges each release pull request once its checks pass. Follow these steps when the
job left one open.

1. Find the open pull request from the `release-please--branches--main` branch. Expect it to bump
   the version and update the changelog of each package it releases. When the bump changes the
   lockfile or the formatting, the release job adds a commit that fixes them.
2. Wait for the pull request's checks to pass. Expect `gh pr checks <pr number> --repo zgeoff/boxxy`
   to show each check as `pass`.
3. Merge the pull request. Expect a new `Main` run whose release job creates a tag for each released
   package.
4. Watch the run:

   ```bash
   gh run watch --repo zgeoff/boxxy
   ```

   Expect its publish job to run `npm publish` for each released package. Expect its release-assets
   job to attach `boxxy-linux-x64`, `boxxy-hook-plugin.tar.gz` and `SHA256SUMS` to
   `@boxxy/cli@<version>`.

5. Check the registry:

   ```bash
   npm view @boxxy/<folder>@<version> version
   ```

   Expect the version you released. Right after a publish, `npm view` can print nothing, or answer
   `E404` for a package that npm never held. Run the command again until it prints the version.

6. Check the CLI's release assets in an empty folder:

   ```bash
   gh release download '@boxxy/cli@<version>' --repo zgeoff/boxxy -p boxxy-linux-x64 -p boxxy-hook-plugin.tar.gz -p SHA256SUMS && sha256sum -c SHA256SUMS
   ```

   Expect `OK` for `boxxy-linux-x64` and `boxxy-hook-plugin.tar.gz`.

## Recover a release blocked by a workflow change

The release App's token has no permission to change workflows. When a commit after the release merge
commit on `main` changes a file in `.github/workflows/`, GitHub refuses to let that token create a
tag on the merge commit. The release job then fails before release-please runs. Every later release
run fails the same way until you create the tags with your own token, which needs the `workflow`
scope.

1. Read the merge commit of the release pull request:

   ```bash
   gh pr view <pr number> --repo zgeoff/boxxy --json mergeCommit --jq .mergeCommit.oid
   ```

   Expect a 40-character commit ID, `<merge commit>`.

2. Do steps 3 and 4 for each package that the pull request released.
3. Print the package's changelog at the merge commit, with
   `git show <merge commit>:<path>/CHANGELOG.md`. Save the section for the released version to a
   file, `<notes file>`. Expect the file to start with the version's heading.
4. Create the package's release and tag at the merge commit:

   ```bash
   gh release create '@boxxy/<folder>@<version>' --repo zgeoff/boxxy --target <merge commit> --title '@boxxy/<folder>@<version>' --notes-file <notes file>
   ```

   Expect `gh release view '@boxxy/<folder>@<version>' --repo zgeoff/boxxy` to show the release.

5. Mark the pull request as tagged, so release-please stops retrying it:

   ```bash
   gh pr edit <pr number> --repo zgeoff/boxxy --remove-label 'autorelease: pending' --add-label 'autorelease: tagged'
   ```

   Expect the pull request to carry the `autorelease: tagged` label.

6. Find the `Main` run of the merge commit, `<run id>`:

   ```bash
   gh run list --repo zgeoff/boxxy --workflow main.yml --commit <merge commit> --json databaseId --jq '.[0].databaseId'
   ```

   Expect one run ID.

7. Run every job of that run again, so its publish job and its release-assets job find the tags at
   the run's commit:

   ```bash
   gh run rerun <run id> --repo zgeoff/boxxy
   ```

   Expect the run to publish each released package and attach the CLI's files. Expect the release
   job to pass on the next push to `main`.

## Recover a release that failed to ship

A release can create its tags and then fail to publish or to attach the CLI's files, such as during
an npm outage. Run the failed jobs of the run that created the tags again. The publish skips each
version that npm already holds, and the attach uploads only the files that the release lacks.

1. Find the failed run, `<run id>`:

   ```bash
   gh run list --repo zgeoff/boxxy --workflow main.yml --status failure --limit 5
   ```

   Expect the run of the release's merge commit near the top.

2. Run its failed jobs again:

   ```bash
   gh run rerun <run id> --failed --repo zgeoff/boxxy
   ```

   Expect the publish job to publish each package npm lacks, or to print
   `skipping @boxxy/<folder>@<version>: already published` for a version npm holds.

The rerun reads the tarballs and the CLI files that the run stored, which GitHub keeps for 7 days.
After that, run every job again with `gh run rerun <run id> --repo zgeoff/boxxy`, which builds them
again from the same commit.

When the release-assets job fails with `already holds a different` and a file name, an upload that
GitHub cut off can have left an empty file of that name. Check the file's size:

```bash
gh release view '@boxxy/cli@<version>' --repo zgeoff/boxxy --json assets --jq '.assets[] | [.name, .size, .state] | @tsv'
```

When the file shows size `0` or the state `starter`, delete only that file with
`gh release delete-asset`, then run the failed jobs again. Expect the release-assets job to attach
the files the release lacks, then `SHA256SUMS`.

**CAUTION:** A new compile can give a binary with a new checksum. When the release holds some of the
CLI's files already, a run that compiled again fails on the file whose checksum differs, and
attaches no `SHA256SUMS`. Follow [Replace the CLI assets](#replace-the-cli-assets) only for a set
that no image pins yet.

## Replace the CLI assets

The release-assets job never replaces a file that a release holds. To replace the set of a release
that no image pins yet, delete all three files, then run every job of the release's run again.

1. Delete the files:

   ```bash
   gh release delete-asset '@boxxy/cli@<version>' boxxy-linux-x64 --repo zgeoff/boxxy --yes
   gh release delete-asset '@boxxy/cli@<version>' boxxy-hook-plugin.tar.gz --repo zgeoff/boxxy --yes
   gh release delete-asset '@boxxy/cli@<version>' SHA256SUMS --repo zgeoff/boxxy --yes
   ```

   Expect
   `gh release view '@boxxy/cli@<version>' --repo zgeoff/boxxy --json assets --jq '.assets | length'`
   to print `0`.

2. Run every job of the run that created the tag again, with
   `gh run rerun <run id> --repo zgeoff/boxxy`. Expect its release-assets job to attach the three
   files.

## A release that a later run tagged

GitHub keeps one waiting `Main` run, and a newer push replaces it. When that happens to the run of a
release's merge, the newer run tags the merge commit, which is not its own commit. Its publish job
and its release-assets job then warn `no release tag ... points at` the run's commit, and ship
nothing. A rerun of that run ships nothing either.

No workflow in this repo ships such a release. Leave its tags in place: the next release ships its
changes, at a new version.
