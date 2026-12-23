# auth-admin

With the `boxxy auth` commands, the owner registers a client that may ask for a grant, enrolls a
passkey, and lists and revokes the public door's grants. The server answers them for the `owner`
caller only, and serves none of them as an MCP tool.

## Sub-features

- client: `auth client add` registers a client under a name and its redirect URIs,
  `auth client list` shows it, and `auth client remove` removes it.
- passkey: `auth passkey enroll` prints a one-time link and token that enroll one passkey, and
  `--human` says to open the link in a browser now and enter the token. The link opens the local
  door's enrollment page. Can't be driven past the page: enrolling a passkey needs a browser
  authenticator, which a verify run has none of.
- grant: `auth grant list` shows the grants clients hold, and `auth grant remove` revokes one. Can't
  be driven: a grant needs a passkey sign-in with a browser authenticator, which a verify run has
  none of, so the list stays empty.
- refusals: the server refuses a second client of the same name and a client with a bad redirect
  URI, and the CLI exits non-zero with the refusal and its next command.
- caller refusals: the server refuses another caller with `owner_only`, a token the door issued with
  `door_token_refused`, and every `auth` command with `auth_not_configured` when it runs without a
  door. Can't be driven: `boxxy run` runs the CLI with the owner's token only, `/mcp` serves no
  `auth` command as a tool, and the local server always runs with a door. The door's service clients
  drive `/mcp` in [mcp-tools](feature-mcp-tools.md).

## How a user reaches it

- The owner runs the `boxxy auth` commands with the owner's token, as in
  [carry-item](feature-carry-item.md).

## How to drive it

```wringer
bun verify boxxy run -- auth client add 'Notes app' --redirect-uri https://notes.example/callback
bun verify boxxy run -- auth client list
bun verify boxxy run -- auth passkey enroll --human
bun verify boxxy run -- auth grant list
```

- `client add` shows the new client's ID, and `client list` shows the client with its redirect URIs.
  Remove it with `auth client remove` and the ID.
- `passkey enroll` prints a link and a token; with `--human` it also says where to enter the token,
  and that the link enrolls one passkey and expires soon.
- `grant list` shows no grant.
- To see a refusal, add the same client name again, or pass a redirect URI with a fragment, such as
  `https://notes.example/callback#top`. `bun verify boxxy run` then fails with the CLI's refusal in
  its message.

## Gotchas

- A client name is unique in the run, so add each client under a name no earlier check used, or
  remove the earlier client first.
- Each `passkey enroll` makes a new link, on the local door's loopback origin.
