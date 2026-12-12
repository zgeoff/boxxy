# Releasing

Publish a new public package or recover an unfinished GitHub or npm release. CI releases the public
packages in the release manifest at one shared version. Keep the private deployment example out of
the release manifest.
After a releasable push to `main` passes checks and packing, CI opens or updates the release pull
request if `RELEASE_ENABLED` is `true`.

## Publish a new package

1. Remove `"private": true` if present. Add the package to `release-please-config.json` and the
   sorted linked versions group. Use `@boxxy/<folder>` as its component and `0.1.0` as its initial
   version. Confirm both entries with `bun test release-please-config.test.ts`.
2. Outside the workspace packages, prepare a public `0.0.1` placeholder with the real package name
   and `repository` field. Set `publishConfig.access` to `public`. Call the version a placeholder in
   the README. Copy the package's MIT license. Leave out the package code so CI publishes the first
   version with code and provenance. From the repo root, run
   `npm-first-publish check <placeholder-dir> main.yml`. Expect a saved plan. See the
   [npm-publish skill](https://github.com/zgeoff/skills/tree/main/skills/npm-publish).
3. **npm makes the placeholder public and permanently reserves its name and version.** Have the
   owner run `npm-first-publish` in their terminal and complete npm's two-factor authentication. If
   the publish stops partway, have the owner rerun the saved plan for the remaining packages. If the
   checkout moved, run the check again for the unpublished packages first. Confirm that
   `npm view <name>@0.0.1 version` returns `0.0.1`.
4. **npm expires the trusted publisher after two days without a successful first CI publish.** Once
   the package exists on npm and its pull request is ready to merge as a `feat` or `fix`, have the
   owner run `npm-first-publish trust <package-path> main.yml --env release` from the repo root. If
   setup stops partway, resume from the package that failed. Verify that npm trusts this repo's
   `main.yml` in the `release` environment and allows `npm publish`.
5. **Merging can start the first public release with code.** Once the owner sets up the trusted
   publisher, ask them to merge the package pull request. Confirm npm lists the version with
   `npm view <name>@<version> version`.

## Merge a release pull request that stays open

1. Check why the release job left the pull request open. Fix failed checks before asking for a
   merge.
2. **Merging can publish versions that you cannot replace on npm.** Once checks pass, ask the owner
   to merge the pull request if it still needs a manual merge. CI can publish from the merge commit
   once checks and packing pass, the release job succeeds, and the tags point at the merge commit.

## Recover missing release tags

If GitHub blocks the release App from tagging the merge commit after a workflow change on `main`,
recover the tags by hand.

1. Find the merge commit and the package versions in the release pull request. Check which tags and
   GitHub releases exist. If any tag points at a different commit, stop and tell the owner.
2. **You will publish GitHub releases and create any missing tags.** Get the owner's approval and
   use GitHub credentials with the `workflow` scope. For each missing release, use the version's
   changelog entry from the merge commit as its release notes. Run
   `gh release create <tag> --target <merge-sha> --notes-file <notes-file>` with a tag of
   `@boxxy/<folder>@<version>`. If the release exists without its tag, create the tag with
   `git push origin <merge-sha>:refs/tags/<tag>`. If recovery stops partway, repeat step 1.
3. **Changing the label early can leave a release without its tags.** Verify that every release
   exists and every tag points at the merge commit. Replace `autorelease: pending` with
   `autorelease: tagged`.
4. **CI can publish the release to npm when you rerun the jobs.** Rerun all jobs of the `Main` run
   for the push that included the merge commit. Follow
   [Recover an incomplete npm publish](#recover-an-incomplete-npm-publish) if npm still lacks a
   version.

## Recover an incomplete npm publish

1. Find the `Main` run for the push that included the release merge commit. While that run waits,
   GitHub can replace it with a run from a newer push. The later run can tag the merge commit and
   can publish only from its own commit.
2. Fix the cause of the failure before retrying. If npm rejected trusted publishing, check the
   workflow, environment, permission to publish and the setup date for the trusted publisher.
   **Replacing the GitHub publisher revokes the existing one before adding the new one.** If the
   trusted publisher expired or its settings are wrong, have the owner run
   `npm-first-publish trust <package-path> main.yml --env release --replace` for the affected
   package.
3. **CI can publish every missing version in the release when you retry.** If the tarballs are
   still available, rerun the failed jobs for the merge commit. If the tarballs have expired after
   seven days or a later run created the tags, rerun all jobs for the merge commit. CI skips versions
   that npm has. If you cannot rerun the jobs for the merge commit, leave the tags in place and
   ship the changes in the next release. After a successful rerun, confirm each recovered version
   with `npm view <name>@<version> version`.
