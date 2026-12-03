# Publish the report

Run this at step 10 of Check a change, after you push the branch and open the PR.

1. Check that `CLOUD_FILES_URL` and `CLOUD_FILES_TOKEN_REF` are set. When either is empty, stop and
   report it as a blocker. `CLOUD_FILES_URL` is the file host that takes the local target's evidence
   files. `CLOUD_FILES_TOKEN_REF` is the 1Password `op://` reference to the upload token. Never run
   `op read` on its own: it prints the token.
2. Publish the report, even when you skipped a feature. Read the token in a subshell, so it never
   sits in your shell. Because `&&` joins them, a failed `op read` stops the command before
   `publish` runs:

   ```bash
   (CLOUD_FILES_TOKEN="$(op read "$CLOUD_FILES_TOKEN_REF")" && export CLOUD_FILES_TOKEN && bun verify publish)
   ```

   To write to a PR other than the branch's own, add `--pr <number>`. When `op read` fails, stop and
   report it as a blocker.

3. Expect: `ok: true`, and `data.action` of `created`, `replaced` or `unchanged`. It writes the
   report into the PR's description, the only report the gate reads. After a later edit or rebase,
   run `publish` again, so the report marks each stale verdict.
