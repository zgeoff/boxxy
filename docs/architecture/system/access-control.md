# Access control

You control who can call boxxy and what they can do through the middleware you install on the
server. A request from outside the server starts without a caller, even when it comes through the
public MCP endpoint with a verified token. The server runs validated RPC and MCP calls through the
same ordered middleware chain and requires a caller at the end of the chain. Middleware can re-enter
the chain with the same caller or name a different one.

```mermaid
flowchart LR
    RPC["/rpc"] -->|Validated call| Chain["Middleware chain"]
    MCP["/mcp"] --> Door["Public door"]
    Door -->|Verified request, validated call| Chain
    Chain -->|Named caller and allowed call| Procedure["Procedure"]
    Chain -->|Refused call| Fact["call.refused"]
    Chain -->|Validated delegated call within depth limit| Chain
```

A caller is the name the server uses for access checks and to attribute actions such as filing an
item, sending it a message or retrying a run. Middleware is code supplied by the server installation
that can name a caller, refuse a call or act on its answer.

## Caller identity

Supply at least one middleware at startup. You set the chain and its order at installation. The
server keeps both when a deployment goes live or a draft loads. The server has no role or permission
registry. To reserve an action for the owner, check the caller name in middleware before letting the
procedure run. The server reserves its own `auth.*` procedures for the owner, whatever your
middleware allows. See [Managing the public door](#managing-the-public-door).

The fixed-token middleware maps bearer tokens to names you supply. It rejects the configuration if
you assign one token to two names, so each configured token identifies one caller in that
middleware. The OAuth middleware uses the verified client name for tokens issued after the owner's
passkey sign-in and the `service:`-prefixed client name for service tokens. A call made with the
owner's approval therefore identifies the client. Use distinct names for different callers across
authenticators, because the server compares names without an issuer.

The public door is an optional HTTP entry point. It keeps the authorization database, issues OAuth
tokens and verifies them before passing MCP requests to boxxy. The door rejects tokens from grants
you revoke. To manage it, see [Managing the public door](#managing-the-public-door).

Service clients exchange a secret for an access token. Keep the sign-in secrets with the clients and
configure the door with their digests. The door refuses static bearer tokens in the service client
configuration.

Send `SIGHUP` to reload the service client file. The door replaces the client set even if the valid
file lists no clients. If you configure a service client file, the door starts only when that file
exists and is valid. If the file is missing or invalid during a reload, the door keeps the current
client set.

## Managing the public door

To let the owner manage the door's sign-in, pass the door to `startServer` as `authDoor`, as in the
[auth-oauth README](../../../adapters/auth-oauth/README.md#usage). The server then serves six
`auth.*` procedures on `/rpc`, and serves none of them as an MCP tool. Run them with the CLI:

| Command                                      | Procedure                                                   |
| -------------------------------------------- | ----------------------------------------------------------- |
| `boxxy auth passkey enroll`                  | `auth.passkey.enroll`                                       |
| `boxxy auth client add`, `list` and `remove` | `auth.client.add`, `auth.client.list`, `auth.client.remove` |
| `boxxy auth grant list` and `remove`         | `auth.grant.list`, `auth.grant.remove`                      |

`boxxy auth passkey enroll` prints a one-time link and token. Open the link in a browser before it
expires, and enroll one passkey there. To see a command's flags, run it with `--help`, as in
`boxxy auth client add --help`.

Run these commands with the install's own owner credential. The server refuses an `auth.*` call and
writes a `call.refused` fact in these cases:

- with `owner_only` when the caller isn't `owner`, whatever your middleware allows;
- with `door_token_refused` when the bearer token is one the door issued, even when the caller is
  `owner`. The OAuth middleware names a grant's caller after its client, and a client may be named
  `owner`. A passkey enrolled with such a grant would outlive the grant.

A server started without `authDoor` answers each `auth.*` call with `auth_not_configured`.

## Read and write scopes

Set each procedure's effect in the contract to `read` or `write`. The OAuth middleware verifies a
bearer token when the request includes one and the call has no caller yet. When the middleware
authenticates a call, it requires the scope that matches the effect. Keep the effect accurate when a
procedure starts changing boxxy state, because the server uses the same effect for RPC and MCP
calls.

An MCP tool's annotations follow its procedure's effect, so a client can tell a read from a write
before it asks you to approve a call. A tool of a `read` procedure has `readOnlyHint: true`. A tool
of a `write` procedure has `readOnlyHint: false`, and its `destructiveHint` and `idempotentHint`
come from the tool table in `@boxxy/contract`, which the type check requires for each write tool.
Every tool has `openWorldHint: false`: a call reads or writes boxxy's own store, and a put also runs
the deployment's check in an evaluator the server starts. What that evaluator may reach is up to the
install, as [evaluator isolation](../deployment/evaluator-isolation.md) says.

The public door verifies the token to admit the MCP request. If middleware does not recognize a
credential, another authenticator can still handle the call. When the OAuth middleware names the
caller and finds a scope mismatch, it stops the chain and makes the client name available for the
refusal record. Both built-in authenticators leave an existing caller in place, and the fixed-token
middleware attaches no scope. Let the OAuth middleware name OAuth callers so it checks their scopes.
If access depends on the item or run, check the caller and the target together before continuing.
Use a procedure when the policy needs stored facts about the target, because the target summarizes
fields from the parsed input.

The draft store uses the caller name to select drafts for listing and to check which draft the
caller can file a try on. If you try to file against another caller's draft, the procedure returns
`draft_not_found`. You get the same error for an expired or unknown draft. Keep this check in the
procedure because it applies even after middleware grants write access. For a filed try, `try.get`
looks up the try by ID and relies on middleware for access.

## Delegated calls

Middleware can call a served procedure through a typed client. When you obtain the client in
middleware, it takes the caller at that point or a name you supply. The server runs a validated call
within the depth limit from the beginning of the chain and passes along the original HTTP request.
If a built-in authenticator receives a call with a caller, it keeps that caller and skips any scope
check. Policy middleware can still refuse the delegated call. Enforce limits on delegation in
trusted middleware when the OAuth middleware skips its scope check. The server refuses validated
calls beyond four levels of delegation before running middleware.

Refuse before continuing the chain. When middleware returns an answer after calling the
continuation, the server uses the continuation's answer. If you call the continuation again, you get
the same answer. If you first call it after the chain receives the middleware's answer, the server
never starts the procedure through that continuation. Middleware can inspect success or a declared
error and make a separate call in response. Use the typed client for that call so it has its own
access check and result.

## Streamed calls

A streamed procedure, such as `item.watch`, passes the middleware chain once, when the caller
connects. A refusal ends the call before the stream starts. The server checks no access again while
the stream runs, so a stream stays open after you revoke the grant whose token opened it. The server
serves `item.watch` on `/rpc` only, because an MCP tool call must end. See
[flow replay](../work/flow-replay.md#watching-the-items-that-await-a-message) for what the watch
sends.

## Feed deliveries

A plug-in's feed delivers events to the server without a call, so a delivery passes no middleware
and has no caller. The feed is code that the server install supplies, as a worker's host is. The
items a delivery files record the source that filed them in `filedBy`, so the owner can tell them
from the items a caller filed. See [item sources](../work/item-sources.md).

## Refusal records

If middleware refuses a call, the call exceeds the depth limit or the chain ends without a caller,
the server writes one `call.refused` fact in its own transaction before returning `call_refused`. In
the fact, the server records the procedure, its target, the caller if known and the reason. The
refused procedure never runs. A delegated call that ran before the refusal has its own result.

When the public door rejects a request, that request never reaches the middleware chain. The door
checks `Host` and any `Origin` sent on a `POST` against the configured values and allowed loopback
addresses. Look in the door's security log for rejected bearer tokens. A procedure that runs can
return a declared error such as `draft_not_found`.

A declared error's `next` names the caller's next step. Over `/rpc` it holds a CLI command, such as
`boxxy item list`. Over `/mcp` it holds a tool the server lists, such as `boxxy_item_list`, and the
refusal holds no `next` when no tool helps, as for `call_refused`. Each declared error in
`@boxxy/contract` names its tool or null. The server's MCP handler swaps it in, and keeps the code,
the message and the rest of the data. When the CLI command carries the call's values, such as the
run key to copy a try at, the message names those values too.
