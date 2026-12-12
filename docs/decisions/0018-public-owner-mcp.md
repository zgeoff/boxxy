# 0018: A public OAuth endpoint for the owner's MCP tools

- Date: 2026-11-13
- Updated: 2026-12-09
- Decided by: the owner
- Status: decided

## Decision

The owner can enable a separate public endpoint for MCP tools. Require OAuth on that endpoint and
keep owner RPC on the private listener. Use the same middleware in the server install to check
public MCP and private RPC calls.

## Why

- The owner's hosted assistant needs to reach boxxy from outside the owner's private network.
- With a separate endpoint for MCP, the owner can keep RPC off the public internet.
- With OAuth, the owner controls which clients can use the public endpoint.

## Rejected alternatives

| Option                       | Why not                                               |
| ---------------------------- | ----------------------------------------------------- |
| A private relay to owner RPC | The owner would have to run a relay or forward a port. |
| Sign-in by approving a code  | boxxy would have to issue an owner token.             |
