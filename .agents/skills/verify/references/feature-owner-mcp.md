# owner-mcp

An MCP client with no person at the keyboard calls the owner's tools at boxxy's public door, an MCP
endpoint with an OAuth server in front. The client signs in as a service client: it trades a client
ID and a secret for an access token with a scope. With a `read` token, the client may call only the
read tools, such as `item_get`. With a `write` token, it may call every tool, such as `item_file`.

## Sub-features

- sign-in: a service client signs in with the `client_credentials` grant, and the door lists the
  owner's tools to it.
- read tools: `mcp tools` marks the tools that a read token may call. A write tool refuses a read
  token. Can't be driven on `local`: the local client holds both scopes.
- tool calls: a tool answers what the matching CLI command answers, in `structuredContent`. A failed
  call sets `isError` and has no `structuredContent`. Its `content` holds the server's error as
  text, with the error's code and reason.
- one handler: an item that a tool files shows in the CLI, and the reverse.
- client admin: the owner manages clients and grants with `boxxy auth`. Can't be driven on `local`:
  the harness serves the door beside the server, and the server's own listener has none.

## How a user reaches it

- An MCP client connects to `/mcp` on the public door's origin, after it reads the door's OAuth
  metadata.
- The owner manages clients and grants with the `boxxy auth` commands.

## How to drive it

```wringer
bun verify mcp tools
bun verify mcp call item_file --args '{"repo":"example/app","title":"Show the queue depth","outcome":"The status page shows how many items wait.","held":{"reason":"A check of the public door filed it."}}'
bun verify mcp call item_list --args '{"state":"held","text":"queue depth"}'
bun verify mcp call runner_status
bun verify boxxy run -- item list --held
```

- The `mcp` commands sign in for you, as the service client that `bun verify up` minted with the
  read and write scopes.
- Keep `held` in the `item_file` line, so no tick claims the item while you drive other features.
- Read the filed item with `bun verify mcp call item_get --args '{"item":"<item>"}'`, by its ID and
  by its short reference. Both come back from `item_file`.
- To check the deployed door, follow [Check the deployed door](prod.md).

## Gotchas

- A failed tool call still succeeds as a `bun verify` command. Read `data.isError` on each
  `mcp call`.
- On `prod`, the CLI refuses a write before the door sees it.
