# 0019: Operators set credential scope in the server config

- Date: 2026-11-19
- Updated: 2026-12-10
- Decided by: the owner
- Status: decided

## Decision

The operator uses the server config to set which steps each agent with credentials can run. The
operator can limit those steps to specific repos. Without a repo limit, the agent can run those
steps in any repo. Within the operator's grant, deployment authors choose which agent runs each
step in the recipe.

See how the host [checks agent permissions](../architecture/work/attempts.md#agent-sessions).

## Why

- The operator must deploy the server to change a grant. Authors can change recipes through pull
  requests. They cannot widen a grant that way.
- The operator can give a live check access to production credentials only for the repo it checks.

## Rejected alternatives

| Option | Why not |
| --- | --- |
| Put grants in the deployment | Anyone who can merge a deployment pull request could grant access to production credentials. |
| Use one live agent with every repo's production credentials | Each live check would run with credentials for systems it never touches. |
| Keep separate lists for review and live agents | Two sets of checks for the same rule could disagree. |
| Issue a credential for each work item | Operators would need a service to issue credentials and a way to define what each credential allows in each production system. |
