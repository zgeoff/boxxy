# API and auth

Everyone who talks to boxxy calls the same set of procedures: the owner at a terminal, the owner's
agent, the owner's assistant from anywhere, and an agent working inside a session. The server serves
one contract on up to three listeners, and decides what a caller may do from the listener that took
the request and the token it carries. A session in an imp can call only the few procedures its own
work needs. The imp broker proves which machine sent each of its calls, and the server checks that
machine against the attempt it started there, so such a session can never act for another one. A
session on atc's own machine is the exception, as [the paths](#the-paths) says. Read this doc before
you add a procedure, change who may call one, or change a listener.

[The CLI and the hooks](./cli-and-hooks.md) covers the `boxxy` command that calls these procedures.
[Attempts](../work/attempts.md) covers the attempt row that records a session's caller.
[Notices](../work/notices.md) covers the notice procedures. The [overview](../overview.md#terms)
defines the shared terms.

## The listeners

```mermaid
flowchart LR
  cli[the CLI] --> owner_l["owner listener: /rpc, /mcp"]
  agent[the owner's agent] --> owner_l
  assistant[the owner's assistant] --> public_l["public listener: OAuth, /mcp"]
  session[an agent in a session] --> broker[the imp broker]
  broker --> worker_l["worker listener: /rpc, /mcp/session"]
  owner_l --> router[one router]
  public_l --> router
  worker_l --> router
```

The contract lives in `@boxxy/contract`, and the server builds one oRPC router from it for every
listener. Each caller reaches only the procedures its path allows ([the paths](#the-paths)). Set
each listener's address in the server config.

- **The owner listener** serves `/rpc` for the CLI, `/mcp` for the owner's agent, and `/healthz`. It
  runs a request with no token as the owner, so the owner's private network is its only gate.
- **The worker listener** serves `/rpc` and `/mcp/session`, and the broker sends every session's
  requests here. It answers 401 on every path, unknown ones included, to a request without the
  worker token, so a caller with no token learns nothing of the routes.
- **The public listener** serves `/mcp`, the OAuth routes and the sign-in pages, for the owner's
  assistant off the private network. The server opens it only when its config has a `publicDoor`
  section ([the public door](#the-public-door)).

Only programs call the owner and worker listeners, so both refuse a request a browser page sent: one
with an `Origin` header, or a `Sec-Fetch-Site` other than `none`. Without that check, any page the
owner opened could write to the owner listener, which needs no token: a browser sends a `text/plain`
POST with no CORS preflight, and DNS rebinding lets a page pass for the listener's own origin.

## The procedures

Each procedure is `<group>.<verb>`, and its MCP tool, if it has one, is `<group>_<verb>`. Each
procedure sets its own tool name, so renaming a router key never renames a tool. An answer the
caller acts on in its normal flow is one member of the procedure's output union, and each member has
its own `kind`; a call that names something that doesn't exist throws a typed error. The CLI ships
in the agent image, which can lag a server deploy. Never remove or rename anything that the previous
CLI's session commands send or read.

Each tool lists the four MCP annotations, `readOnlyHint`, `destructiveHint`, `idempotentHint` and
`openWorldHint`, because a client that finds none treats the tool as a write that deletes and
reaches outside boxxy, and asks before every call. A procedure takes its tool from one of seven
builders in `libs/contract/src/tools/`, one per kind of tool, and a contract test fails for a tool
without all four. A tool is destructive only when it removes or irreversibly closes something, and
open-world only when it reaches a system outside boxxy: GitHub, or pepys for the two reports. A tool
is idempotent only when a repeat with the same input changes nothing, so a call that appends a fact
each time is not.

The contract's access table gives each procedure its caller (`owner`, `session`, `hook` or
`owner-or-session`), the actor its [fact](./facts-and-pepys.md) records, the MCP endpoint that lists
it, its CLI usage line, and the scope the public listener requires. Give each procedure to the
narrowest caller whose job needs it:

- **The owner's agent** files and steers work, so the owner's `/mcp` lists every procedure that
  changes an item, every read, the runner's pause and resume, and the notice procedures. Only the
  owner can file, release or list held items, because a held item is the owner's draft.
- **`runner.status` and `attempt.current` return each attempt as a summary:** its ID, item, phase,
  number, round, mode, state, failure, refusal, exit detail, pool, runner, atc session, claim, start
  and end times, and outcome name. `runner.status` gives every time as an ISO 8601 string in UTC, as
  `item.get` does: the attempts' times, `waitingSince`, the capacity refusal, the notices and the
  outbox times, with `lag` the one number, in minutes. A summary leaves out the launch prompt, the
  input, the close-out body, the field values and the caller, which can run to many kilobytes for
  each attempt. `attempt.current` still returns the attempt's `input` beside its summary. To read
  one attempt in full, call `attempt.get` with its attempt ID: it returns the launch prompt, input
  and close-out, takes the owner's `read` scope as `item.get` does, and answers `NOT_FOUND` for an
  unknown ID. `item.get` has its own [short view](#the-short-views-of-item-reads).
  `attempt.transcript`, with the same scope, pages through an attempt's saved
  [transcript](../work/sessions.md#saving-the-transcript) with `limit` and `cursor`, where `cursor`
  is the last page's `next`. It answers `saved` with the header and the attempt's own rows, and
  `limit` and `cursor` count only those rows. Until cleanup saves the transcript it answers
  `not-saved`, and when the save failed it answers `missing`. Its caller is `owner-or-session`, so a
  retry's session can read the failed attempt's transcript that its prompt names. A session calls it
  on the worker path for an attempt of its own item, and gets `NOT_FOUND` for any other attempt.
- **The owner's sign-off** has two procedures, both owner-only ([below](#the-owners-sign-off)).
- **A session** gets six tools on its own endpoint, `/mcp/session`, so its tool list holds nothing
  that changes another item. `attempt.current` gives the session its attempt ID, phase, close-out
  schema, outcome names, skills and the item's notes. `attempt.evidence` records evidence such as a
  test run, a CI check or a `bun verify` feature. Its `kind` is `test`, `ci-run`, `live-check`,
  `check` or `verdict`, and `observed` goes with the first three only: an input that sends it with a
  `check` or `verdict` fails validation. When a session sends evidence again with the same kind and
  ref, and the same head for a checked kind, the server writes nothing and returns the first
  evidence ID. The server reads a checked kind from GitHub before it records it, and the answer can
  be a refusal or `retry` ([evidence](../work/attempts.md#evidence)). `attempt.closeOut` sends the
  close-out, including any new work the session found, which settle drops when it duplicates an
  existing item. It answers `retry` when a build close-out's head read fails. `attempt.note` stores
  a progress note of up to 2,000 characters on the session's live attempt, which holds at most 50
  notes. When the attempt fails with no close-out, the next attempt's prompt holds its notes
  ([a retry](../work/pipeline.md#what-a-retry-gets)). `attempt.note` writes no fact.
  `attempt.listItems` and `attempt.getItem` read other items of the session's repo
  ([the session's reads](#a-sessions-view-of-other-items)).
- **The hooks** call `attempt.bindSession`, which binds a session to its attempt, and
  `attempt.recordPullRequest`, which links a pull request. Neither is an MCP tool.
- **Some owner procedures have no MCP tool,** so an agent that works through the MCP tools can't
  call them, and the owner calls them with the CLI. `outbox.retry` acts on the whole outbox and
  writes no fact that would show who called it, so it stays out of the tools an agent calls.
  `rules.dryRun` takes a whole rules file as input. The six `auth` procedures manage who may reach
  the public listener, so they stay on the private owner listener.

One root middleware runs the access check for every call, on `/rpc` and both MCP endpoints, before
any handler runs, and handlers never repeat it. It also logs each internal error with the procedure
and the `item` and `attempt` values of its input, and nothing else from the input, so a close-out
body or a token never reaches the log.

## The short views of item reads

`item.get` and `item.list` answer with a short view by default, about 300 tokens for an item, so
that an agent asking how an item is doing does not read its acceptance lists, body, evidence and
revisions. Both take an optional `include`, an array of distinct names. Each name adds one part in
full. A repeated or unknown name fails validation. The CLI's `item show` and `item list` name every
part they need, and print the whole item as it was before the short views.

- **An `item.list` row** holds `ref`, `id`, `title`, `kind`, `repo`, `state`, `reason`, `position`
  and `filedAt`. `state` and `reason` come from the item's derived state, and `reason` is null when
  that state has none. `position` is one line: `build, round 1` for a phase, `ended (reviewed)` for
  an end, and `hold (attempts used up), resumes at build, round 2` for a hold. `item.list` takes
  only `outcome`, `acceptance` and `record` in `include`, and refuses any other name with
  `BAD_REQUEST`.
- **The `item.get` short view** holds the row with `labels`, `closedAt` and `latestNote`, the latest
  3 attempts newest first, the `url` and `state` of each pull request, and `more`. `latestNote`
  holds the time and first 200 characters of the newest note, with an ellipsis when cut, while the
  item is held, waiting or blocked, and is null in any other state. An attempt holds its ID, phase,
  number, state, failure, outcome and times, a `refusal` line of the form
  `<code> (<problem>): <message>`, without the parentheses when the refusal has no problem, and
  `exitDetail`, atc's short text for why the session ended, null when there is none.
- **`more` counts every part the view leaves out:** `acceptance`, `notes`, `evidence`, `revisions`,
  `relations` and `attempts` (the total). A part that `include` adds is absent from `more`.
- **The names of `item.get`:** `outcome`, `body` and `acceptance` add those fields to `item`.
  `notes`, `relations` and `revisions` add the lists of that name. `evidence` adds the evidence rows
  and the whole pull request rows. `attempts` lists every attempt in place of the latest 3, and
  `session` adds each attempt's `atcSession`, `runner`, `pool` and `mode`.
- **Every time is an ISO 8601 string in UTC,** in the short view and in each added part.

## Naming an item

Every item has two names: its ID, a UUIDv7 that never changes, and its short reference, `i-<n>`,
such as `i-12`. [The store](../work/store.md#short-references) numbers each item when it files it.
Every item view that the CLI, the MCP tools and `item.list` return carries the reference in `ref`
beside `id`, and `item.file` answers with the `ref` of the item it filed beside its `item` ID.

These procedures accept either name for an item: `item.get`, the commands on one item, the planning
levers, the source of `relation.add`, the `blockedBy` list of `item.file`, `item.signoff`, the
reports and `attempt.getItem`. One resolver in the server turns the value into an ID. A value in the
form `i-<n>` is looked up by its number, and any other value must be an ID. A reference that no item
has gets the same `NOT_FOUND`, with the value as sent, as an ID that no item has.

The ID stays the name inside boxxy. The [facts](./facts-and-pepys.md), the relations and the attempt
rows name an item by its ID, and `item.list` pages with `after`, a cursor over the ID. The close-out
answers of an agent, such as the targets of the relations it reports and `duplicate.of`, take an ID
only.

## The owner's sign-off

`signoff.list` (MCP `signoff_list`, CLI `boxxy signoff list`) takes the owner's read access. It
lists each item that waits for a [sign-off at merge](../work/pipeline.md#owner-sign-off-at-merge),
oldest first by when it reached the hold: the item and its title, the pull request, the `head` to
answer, the rules and paths that matched, whether the list was `truncated`, and `since`.

`item.signoff` (MCP `item_signoff`, CLI `boxxy item signoff`) takes the owner's write access, an
`item`, the `head` that the list gave, a `verdict` of `approve` or `send-back`, and `findings`. It
checks and writes in one store change, and refuses with a typed error:

| Error                  | When                                                                                 |
| ---------------------- | ------------------------------------------------------------------------------------ |
| `NOT_FOUND`            | the item does not exist                                                              |
| `ITEM_HELD`            | an `item.held` lever is in force on the item                                         |
| `NOT_AWAITING_SIGNOFF` | the item does not wait for a sign-off, or an attempt of it runs                      |
| `STALE_HEAD`           | the head differs from the head of the waiting merge attempt; the error data gives it |
| `FINDINGS_REQUIRED`    | a send-back has no findings                                                          |

Findings over 8000 characters are refused as a bad input, as any other bad argument is. The answer
is the number of the lever that the call wrote.

## The paths

The server picks a request's path from the listener that took it and the token it carries, and the
path sets which procedures the caller may call.

| Path             | Listener         | Caller                                          | The server checks                        |
| ---------------- | ---------------- | ----------------------------------------------- | ---------------------------------------- |
| the owner's path | owner            | the owner, through the CLI or the owner's agent | nothing: the request carries no token    |
| the owner's path | public           | the owner's assistant                           | an OAuth access token the owner approved |
| the worker path  | worker, or owner | a session, or one of its hooks                  | the worker token, then the proven caller |

On the owner and worker listeners, a request that carries a bearer token is on the worker path, and
a wrong token gets 401. The broker sends a session's requests only to the worker listener, but a
holder of the worker token who sends it to the owner listener still gets only the worker path's
power. On the worker path, the middleware refuses every owner procedure with `FORBIDDEN`, so a
session can't close an item, retry one or pause the runner, even though the broker forwards a
request to any URL path.

A session runs in an imp, a cloud machine that reaches only the public internet. It reads a made-up
host name from `BOXXY_URL` and calls it, and the broker answers on that name. The broker adds two
tokens to each request to that name and forwards it to the worker listener: the worker token, a
secret only the broker and the server hold, proves the request came through the broker, and an
identity token proves which machine sent it. The session never holds the worker token.

atc can also run a session on the machine where atc itself runs, outside an imp. That session has no
broker in front of it, so it reaches the server on the owner's path: it can call every owner
procedure, those with no MCP tool included when it runs the CLI, and no session or hook procedure,
because it has no proven caller. boxxy accepts that this session has the owner's power, because
atc's machine already sits on the owner's private network, and a deployment runs its worker sessions
in imps, where the broker is the only way in.

## The public door

The public listener lets the owner's assistant reach the owner's tools from off the private network
([decision 0018](../../decisions/0018-public-owner-mcp.md)). It runs the OAuth server of
[`@zgeoff/mcp-auth`](https://www.npmjs.com/package/@zgeoff/mcp-auth) through
[`@boxxy/auth-oauth`](../../../adapters/auth-oauth/README.md), and serves the owner's tools at
`/mcp`, never `/rpc` or `/healthz`. The `auth` procedures have no tool, so an OAuth token never
reaches them.

Set the listener in the `publicDoor` config section. It listens on loopback by default and speaks
plain HTTP. On any other address the owner puts a TLS-terminating proxy, such as Cloudflare, in
front, and the server refuses to start unless `publicURL` is `https`. `publicURL` is the OAuth
issuer, and `<publicURL>/mcp` is the one resource every token is bound to.

- **The owner adds each interactive client by hand,** with `boxxy auth clients add`. Such a client
  signs in with PKCE S256 and no client secret, and the listener has no dynamic client registration.
- **Every authorization of an interactive client needs the owner.** It takes a fresh passkey
  sign-in, then a consent page listing the scopes asked for, with only `read` ticked to start. The
  owner enrolls a passkey with `boxxy auth enroll`, which prints a one-time link with an expiry.
- **An agent with no person present signs in as a service client.** It sends `service:<name>` and
  its secret to `/oauth2/token` with the `client_credentials` grant, and gets an access token with
  no refresh token. The `serviceTokensFile` holds each service client with its scopes and the sha256
  digests of its secrets, so reading the file gives no usable credential. The server rereads it on
  SIGHUP and keeps the old clients when the new file is invalid, so the owner can add or revoke a
  client without a restart.
- **`read` and `write` are the two scopes.** `read` covers a tool that changes nothing, such as
  `item_get`, and `write` covers every tool that changes state, the runner's pause and resume
  included. The listener registers only a tool whose access-table row has a scope.
- **Tokens are opaque.** `@zgeoff/mcp-auth` sets their lifetimes, the auth database keeps only each
  token's hash, and a reused refresh token ends its grant. The server draws a new signing secret at
  each start, so a restart ends any sign-in in progress.
- **The auth database** is a file only the server's user can read. `boxxy auth clients` and
  `boxxy auth grants` manage it through the owner listener.
- **The listener logs each sign-in outcome and each refused token.** It trusts the client address in
  Cloudflare's `CF-Connecting-IP` header only when the socket peer is in `trustForwardedFrom`,
  because any client can send that header.

## A session's view of other items

A session sees the items of one repo: the repo of the item its current attempt works on. The server
finds that attempt from the proven caller, as `attempt.current` does, and never takes the repo from
the request. A duplicate or overlap is work in the same repo, so one repo is enough for triage.
Items of other repos stay hidden, because the session's work, such as a public pull request, could
carry their text into its own repo.

- **A held item stays hidden,** because it is the owner's draft, so `attempt.listItems` refuses a
  `held` filter. `attempt.getItem` answers `NOT_FOUND` alike for an item of another repo, a held
  item and a missing item, so the answer never shows that an item exists.
- **Another session's identity stays hidden.** Both procedures leave out the item's kept session,
  and `attempt.getItem` also leaves out its attempts, evidence and revisions, because those record
  the machine and atc session of whoever worked on the item. It also drops each relation whose other
  item the session can't see.
- **Both procedures only read.** A session has no procedure that edits, notes, retries or releases
  an item.

## The proven caller

Every session and hook procedure needs a proven caller, the hook that binds a session included. The
worker token proves only that a call came through the broker; the identity token proves which
machine sent it. The server makes three checks on every call, and refuses the call when it can't
make one:

1. The root middleware asks the caller proof to prove the request. The proof answers with an issuer
   and a subject, or with nothing, and nothing gets 401.
2. The middleware finds the atc session whose latest attempt row holds that caller; the runner
   recorded the caller there from atc's answer. Two matching sessions get `FORBIDDEN`, and the
   caller is logged. When no session matches, the procedure answers with its `refused` result and
   the reason `no-attempt`.
3. The handler passes the core the attempt ID from the request with the session and caller from
   steps 1 and 2. The core accepts the call only when that attempt is the session's latest and its
   own row holds the proven caller.

The server never takes the session from the request, because a session that could name its own
session could name another one.

In a deployment, `@boxxy/caller-proof-imp` verifies the identity token. The broker signs it with an
expiry, puts it in the `imp-identity` header, and strips any such header a session sends, so a
session can't forge one. The proof gives the token's issuer, and the machine ID as the subject, the
same ID atc reports for the session's host.

The proof accepts a token only from an issuer listed in a trust document: a JSON file with one imp
issuer and the public keys that verify its tokens. In the `trustedIssuers` config section, set the
folders that hold the trust documents, and the audience: the host name sessions call. The server
refuses to start when it can't read a valid document or the folders hold none, so an empty mount
never starts a server that silently refuses every session. With no `trustedIssuers` section at all,
the server proves no request, and refuses every session and hook call.

Only the caller proof and the atc worker name the imp or its token, apart from the one place in the
server that builds the proof; every other package sees an issuer and a subject. The proof doesn't
call the imp library's own session check, because steps 2 and 3 already compare the caller against
the store, and a second definition of "the same machine" could drift from it. The whole scheme needs
a broker that signs each call to the boxxy host and atc that reports each session's host; without
either, every session and hook call is refused.
