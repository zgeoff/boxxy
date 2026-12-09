# Verify maps

boxxy has no feature to verify until the example deployment brings features back.

When boxxy has features, an agent uses each feature a change touches against a running boxxy before
the change merges, the way the owner or an agent session would, and records a verdict that says in
its own words what it checked and what it could not reach. Each feature has a map in the `verify`
skill: what the feature does, its sub-features, how a user reaches it, the commands that drive it,
and what trips an agent up. No check reads a verdict: the reviewer reads it in the pull request's
body.

The `verify` skill in `.agents/skills/verify/` holds the steps of a check, the shape of a map, and
an empty feature index. The repo has no `bun verify` command, no verify registry and no local app to
drive, and CI runs no verify check. A `bun verify` command needs a
[wringer](https://github.com/zgeoff/wringer) registry with at least one target, and boxxy has no app
to target until the example deployment.
