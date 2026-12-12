# 0018: A public OAuth endpoint for the owner's MCP tools

- Date: 2026-11-13
- Updated: 2026-12-09
- Decided by: the owner
- Status: decided

## Decision

Let the owner enable a separate public endpoint for MCP tools. Require OAuth on that endpoint and
keep owner RPC on the private listener. Use the same middleware in the server install to check
public MCP and private RPC calls. Have the owner register each public client and manage passkeys
and grants on private RPC. Require a fresh passkey sign-in and consent for each authorization. Select only
`read` by default. Require `read` for queries and `write` for changes. Refuse unscoped tools.

See [Access control](../architecture/system/access-control.md) for implementation details.

## Why

- The owner's hosted assistant needs to reach boxxy from outside the owner's private network.
- The owner can keep RPC off the public internet by using a separate endpoint for MCP.
- The owner can use OAuth to choose which clients can access the public endpoint.

## Rejected alternatives

| Option                       | Why not                                               |
| ---------------------------- | ----------------------------------------------------- |
| A private relay to owner RPC | The owner would have to run a relay or forward a port. |
| Sign-in by approving a code  | boxxy would have to issue an owner token.             |
