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
procedure run.

The fixed-token middleware maps bearer tokens to names you supply. It rejects the configuration if
you assign one token to two names, so each configured token identifies one caller in that
middleware. The OAuth middleware uses the verified client name for tokens issued after the owner's
passkey sign-in and the `service:`-prefixed client name for service tokens. A call made with the
owner's approval therefore identifies the client. Use distinct names for different callers across
authenticators, because the server compares names without an issuer.

The public door is an optional HTTP entry point. It owns the authorization database, issues OAuth
tokens and verifies them before passing MCP requests to boxxy. Pass the door to `startServer` as
`authDoor`, then run `boxxy auth enroll` to enroll a passkey, `boxxy auth clients add`, `list` and
`remove` to manage clients, and `boxxy auth grants list` and `revoke` to revoke grants. The door
rejects tokens from grants you revoke.

These commands run over `/rpc` for the `owner` caller only, and they are never MCP tools. The server
refuses each `auth.*` procedure with `owner_only` for any other caller, whatever your middleware
allows, and writes a `call.refused` fact. Call them with the install's own owner token. The server
refuses an `owner` call whose bearer token the door issued with `door_token_refused`, and writes a
`call.refused` fact: a passkey grant names its caller `owner` too, and a passkey enrolled through it
would outlive a revoked grant. A server started without `authDoor` answers `auth_not_configured`.

Service clients exchange a secret for an access token. Keep the sign-in secrets with the clients and
configure the door with their digests. The door refuses static bearer tokens in the service client
configuration.

Send `SIGHUP` to reload the service client file. The door replaces the client set even if the valid
file lists no clients. If you configure a service client file, the door starts only when that file
exists and is valid. If the file is missing or invalid during a reload, the door keeps the current
client set.

## Read and write scopes

Set each procedure's effect in the contract to `read` or `write`. The OAuth middleware verifies a
bearer token when the request includes one and the call has no caller yet. When the middleware
authenticates a call, it requires the scope that matches the effect. Keep the effect accurate when a
procedure starts changing boxxy state, because the server uses the same effect for RPC and MCP
calls.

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

## Refusal records

If middleware refuses a call, the call exceeds the depth limit or the chain ends without a caller,
the server writes one `call.refused` fact in its own transaction before returning `call_refused`. In
the fact, the server records the procedure, its target, the caller if known and the reason. The
refused procedure never runs. A delegated call that ran before the refusal has its own result.

When the public door rejects a request, that request never reaches the middleware chain. The door
checks `Host` and any `Origin` sent on a `POST` against the configured values and allowed loopback
addresses. Look in the door's security log for rejected bearer tokens. A procedure that runs can
return a declared error such as `draft_not_found`.
