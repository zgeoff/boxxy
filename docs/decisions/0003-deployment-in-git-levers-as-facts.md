# 0003: Keep deployments in Git and record actions on items as facts

- Date: 2026-11-04
- Updated: 2026-12-09
- Decided by: the owner
- Status: decided

## Decision

Each owner keeps their boxxy deployment in a separate Git repository. They declare fleet policy,
including limits and pool ordering, in typed TypeScript. Before each merge, reviewers check the
pull request and preview which items the proposed flows would move. boxxy loads live
deployments only from reviewed commits. When boxxy evaluates an item, it records which deployment
version it used.

Use the API to act on individual items without waiting for review. Edit an item to change its
urgency or defer it. boxxy records edits, retries, cancellations, closures and messages as facts.

Read how boxxy loads [deployment versions](../architecture/deployment/versions.md).

## Why

- Reviewers can compare policy changes and see which items would move before the changes go live.
- People can trace each dispatch decision to the declarations in a reviewed commit.
- Authors can write branches and loops in TypeScript and catch mismatched types before deployment.

## Rejected alternatives

| Option                                              | Why not                                                        |
| --------------------------------------------------- | -------------------------------------------------------------- |
| Record fleet policy as facts through the API        | People could change dispatch policy without review or preview. |
| Change item urgency through pull requests           | People would have to wait for review.                          |
| Store rules as data and put logic in plug-ins       | Authors would need to add server code for each branch or loop. |
| Write branches and loops in an untyped rules format | Authors would lose type checks on how flows fit together.      |
