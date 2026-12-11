# Verify maps

Before a change merges, an agent uses each feature the change touches against a running boxxy, the
way the owner or an agent session would, and records a verdict, in its own words, of what it checked
and what it could not reach. Each feature has a map in the `verify` skill: what the feature does,
its sub-features, how a user reaches it, the commands that drive it, and what trips an agent up. No
check reads a verdict: the reviewer reads it in the pull request's body.

The `verify` skill in `.agents/skills/verify/` holds the steps of a check, the conventions of the
local target, the feature index and one map per feature. `bun verify` runs
`scripts/verify/verify.ts`, which loads the [wringer](https://github.com/zgeoff/wringer) registry in
`scripts/verify/verify-registry.ts`. The registry has one target, `local`, which starts boxxy's
server from the worktree on an empty store in the run's folder, and puts the example deployment in
`examples/deployment` live. The example's steps run on the `fn` worker and the process worker, so a
check needs no model key and no network. A verdict on `local` proves boxxy's own code against
invented steps, and proves nothing about a live model or GitHub.

The local server lives in `scripts/verify/harness/`, outside every package, because it wires an app
to plug-ins, and the [layout](./layout.md) lets no package import both. Its test,
`start-example-server.test.ts`, carries one essay to its end and one to a hold through the real
server and the real CLI, so `bun run test` checks both journeys on every pull request.

`bun verify lint` checks each command in the skill and its maps against the registry, the feature
index against the registry, and the skill against the installed wringer template. CI runs it when
`verify:lint` is in the `BUN_CHECK_SCRIPTS` list that the [tech stack](./tech-stack.md) gives.
