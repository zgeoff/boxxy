# auth-admin

The owner manages the public door's sign-in with `boxxy auth` commands: registers a client that may
ask for a grant, enrolls a passkey, and lists and revokes grants. The server answers them for the
`owner` caller only, and serves none of them as an MCP tool.

## Sub-features

- clients: `auth clients add` registers a client under a name and its redirect URIs,
  `auth clients list` shows it, and `auth clients remove` removes it.
- enroll: `auth enroll` prints a one-time link and token that enroll one passkey, and `--human` says
  to open the link in a browser now and enter the token. Can't be driven past the link: the local
  server's door serves no enrollment page, so no browser completes the enrollment.
- grants: `auth grants list` shows the grants clients hold, and `auth grants revoke` revokes one.
  Can't be driven: a grant needs a passkey sign-in in a browser, and the local server's door serves
  no sign-in page, so the list stays empty.
- refusals: a second client of the same name, and a client with a bad redirect URI, are refused, and
  the CLI exits non-zero with the refusal and its next command. Another caller is refused with
  `owner_only`. Can't be driven: that needs a second token, and the local server knows only the
  owner's.

## How a user reaches it

- The owner runs the `boxxy auth` commands with the owner's token, as in
  [carry-item](feature-carry-item.md).

## How to drive it

```wringer
bun verify boxxy run -- auth clients add 'Notes app' --redirect-uri https://notes.example/callback
bun verify boxxy run -- auth clients list
bun verify boxxy run -- auth enroll --human
bun verify boxxy run -- auth grants list
```

- `clients add` shows the new client's ID, and `clients list` shows the client with its redirect
  URIs. Remove it with `auth clients remove` and the ID.
- `enroll` prints a link and a token; with `--human` it also says where to enter the token, and that
  it enrolls one passkey and expires soon.
- `grants list` shows no grant.
- To see a refusal, add the same client name again, or pass a redirect URI with a fragment, such as
  `https://notes.example/callback#top`. `bun verify boxxy run` then fails with the CLI's refusal in
  its message.

## Gotchas

- A client name is unique in the run, so add each client under a name no earlier check used, or
  remove the earlier client first.
- Each `enroll` makes a new link. The link's host is a stand-in, so it opens nothing.
