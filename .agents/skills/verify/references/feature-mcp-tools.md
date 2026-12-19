# mcp-tools

An agent's MCP client signs in at the public door as a service client, lists boxxy's tools, files an
item, reads why the item sits where it is, and sends it a message. Each tool call runs as the
service client, so each fact it writes names that client. The example's `memo` item type sends an
`approvalNeeded` report, then waits on an `approve` message.

## Sub-features

- sign-in: the client finds the door's OAuth metadata, and exchanges its secret for a token with the
  `client_credentials` grant. A wrong secret or a door that doesn't answer fails the command.
- list: `tools/list` shows each tool with its description, its input and output schemas and its
  annotations.
- file: `boxxy_item_file` files a memo, and its result holds `structuredContent` with the item and
  `filed`.
- why: `boxxy_item_why` shows the memo's verdict and what it awaits, with each message's schema and
  the report the memo sent before its wait.
- send: `boxxy_item_send` with `approve` ends the memo's wait. A message the memo doesn't await gets
  a refusal as the tool's error result, with `isError` set.
- scope refusal: the read-only client's `boxxy_item_file` gets `call_refused` as the tool's error
  result.
- record: `item.filed` names `service:verify-agent` in `filedBy.who`, `message.received` names it in
  `by`, and the refused filing's `call.refused` names `service:verify-reader`.
- https and forwarded addresses: a deployed door's https URL and its handling of a forwarded
  address. Can't be driven: the local door listens on loopback, on plain http.

## How a user reaches it

- An agent's MCP client connects to the door's `/mcp` URL, signs in, and calls the tools. A service
  client signs in with its secret; a person's assistant signs in with a passkey grant, which
  [auth-admin](feature-auth-admin.md) covers.

## How to drive it

```wringer
bun verify boxxy mcp tools
bun verify boxxy mcp call boxxy_item_file --arguments '{"type":"memo","key":"memo-mcp","title":"Tides","fields":{"text":"Print the tide tables?"}}'
bun verify boxxy mcp call boxxy_item_why --arguments '{"item":"memo-mcp"}'
bun verify boxxy mcp call boxxy_item_send --arguments '{"item":"memo-mcp","message":"reject","value":{}}'
bun verify boxxy mcp call boxxy_item_send --arguments '{"item":"memo-mcp","message":"approve","value":{"approved":true}}'
bun verify boxxy mcp call boxxy_item_file --client reader --arguments '{"type":"memo","key":"memo-mcp-reader","title":"Reefs","fields":{"text":"Print?"}}'
bun verify boxxy record
```

- Each command signs in afresh with the MCP SDK's own client, and shows the client it signed in as,
  with what the server answered. `--client` picks the service client: `agent`, the default, holds
  the read and write scopes, and `reader` the read scope only.
- Read `why` again until the memo awaits `approve`, then send the unknown message while the memo is
  still open: after the memo ends, `boxxy_item_send` refuses with `item_ended` before it looks at
  the message's name.
- After the `approve`, read `why` again until the memo's verdict leaves `waiting`.
- A tool's error result is the command's data, with `ok: true`. The command fails with
  `check-failed` on a failed sign-in, an unknown tool, or a result whose `structuredContent` breaks
  the tool's output schema.
- Read the facts with `bun verify boxxy record` without `--item`: the refused filing's
  `call.refused` names no item.

## Gotchas

- The record can lag a tool call: the outbox sends the new facts to the record file in a batch on
  each pass of its loop, every 100 ms on the local server. When a fact is missing, read the record
  again until it shows, for a few seconds, before you call it lost.
- A `why` read right after a send can still show `waiting`: `why` reads the stored evaluation of the
  last dispatch pass.
- The first evaluator calls of a fresh run can time out, and the tool's error result names the
  timeout. Call the tool again with the same key.
- Each check files a new memo, so replace `memo-mcp` with a key no earlier check in the run used.
