# 0021: Server middleware names and checks each caller

- Date: 2026-12-09
- Decided by: the owner
- Status: decided

## Decision

Keep caller policy in the server installation, outside the boxxy core and deployments. When you install the server, supply one middleware chain that identifies callers and refuses unauthorised calls. The server refuses calls without an identified caller and records each refusal as `call.refused`. Middleware accesses boxxy only through calls. The core attributes facts written by a call to its named caller.

Read [how the server checks callers](../architecture/system/access-control.md).

## Why

- The owner can reserve approvals for themselves and give agents their own identities.
- You can use the same chain to apply your installation's rules before and after a call.

## Rejected alternatives

| Option | Why not |
| --- | --- |
| An authentication port that recognises only the owner | Agents would have to call as the owner. The port would check only identity. |
| An authentication port that identifies callers by name, plus a separate hook | You would need separate rules for what the hook can do after a call. |
| Roles and permissions in boxxy's core | You would have to fit your installation's policy into the core's permission model. |
