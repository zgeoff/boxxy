# Check the deployed door

When your task asks you to check a deploy, run these steps on `prod`, the deployed public door. You
attach to it with no `up`. It refuses every command that changes its state. `done` writes only to
your worktree.

- When a step fails, `doctor` included, give its `data` or `error` in your reply. Skip step 5, and
  still run step 6. You can't fix the deployed server from your worktree.
- Check `owner-mcp` on `local` and run `done` for it again before you publish with
  [Check a change](../SKILL.md#check-a-change). The report holds the latest verdict of each feature,
  so `done` on `prod` replaces the `local` verdict of `owner-mcp`, and `publish` would write the
  `prod` verdict into the PR with none of its evidence uploaded.

1. Run `bun verify use --target prod`, then `bun verify use --feature owner-mcp`. Expect: `ok: true`
   from each.
2. Read the door's origin and the secret of the read-scope client `service:wringer-ro` from the item
   `boxxy verify prod mcp client` in the `boxxy` vault of 1Password. Set both only on the `attach`
   line. Never print the secret:

   ```bash
   item='op://boxxy/boxxy verify prod mcp client'
   origin="$(op read "$item/origin")" && secret="$(op read "$item/credential")" &&
     BOXXY_PROD_ORIGIN="$origin" BOXXY_PROD_MCP_SECRET="$secret" bun verify attach
   unset secret
   ```

   Expect: `ok: true` and `data.status` `running`. When `op read` fails, `attach` doesn't run: give
   the `op` error in your reply, and go to step 6. `attach` starts a background process that holds
   the secret, and signs in for each later command.

3. Run `bun verify doctor`. Expect: `data.passed: true`. On `prod`, the doctor reports the `boxxy`
   check as `skipped`. That check tests the local harness. The other checks test the door:
   - `mcp-door` reads the door's OAuth metadata at `/.well-known/oauth-protected-resource/mcp`. When
     it fails, the deployed server has no public door, or serves it at another URL.
   - `mcp-sign-in` signs the client in and lists the tools. When it fails, the deployed server's
     service-token file lacks the client's digest, or the secret is wrong.

4. Run the reads below. Take an item's ID from `data.structuredContent.items` of the `item_list`
   call, and read that item with `bun verify mcp call item_get --args '{"item":"<item>"}'`. When
   `item_list` gives no items, skip `item_get`.

   ```bash
   bun verify mcp tools
   bun verify mcp call runner_status
   bun verify mcp call item_list --args '{"limit":5}'
   ```

   Expect: `mcp tools` gives `server: "boxxy"`, with `inReadTools: true` on `runner_status`,
   `item_list` and `item_get`. Each call gives `isError: false`. `runner_status` gives
   `structuredContent.paused`, `true` or `false`, and `item_get` gives the item with that `id` in
   `structuredContent.item`.

5. Run `bun verify done --checked '<what you read, and what you saw>'` to record the `prod` verdict.
   Expect: `ok: true`.
6. Run `bun verify detach`, then `bun verify use --target local`. `detach` stops the background
   process and deletes the run's copy of the secret.
