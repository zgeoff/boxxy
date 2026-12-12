# Access control

The server installation decides who can call boxxy and what they can do. A request from outside the server starts without a caller, even when it comes through the public MCP endpoint with a verified token. The server runs validated RPC and MCP calls through the same ordered middleware chain and requires a caller at the end of the chain. Middleware can re-enter the chain with the same caller or name a different one.

```mermaid
flowchart LR
    RPC["/rpc"] -->|Validated call| Chain["Middleware chain"]
    MCP["/mcp"] --> Door["Public door"]
    Door -->|Verified request, validated call| Chain
    Chain -->|Named caller and allowed call| Procedure["Procedure"]
    Chain -->|Refused call| Fact["call.refused"]
    Chain -->|Validated delegated call within depth limit| Chain
```

A caller is the name the server uses for access checks and to attribute actions such as filing an item, sending it a message or retrying a run. Middleware is code supplied by the server installation that can name a caller, refuse a call or act on its answer.

## Caller identity

The installation supplies at least one middleware at startup. It owns the chain and its order, which stay in place when a deployment goes live or a draft loads. The server has no role or permission registry. An installation that reserves an action for the owner checks the caller name in middleware before letting the procedure run.

The fixed-token middleware maps bearer tokens to names supplied by the installation. It rejects a configuration that assigns one token to two names, so a token identifies one caller in that middleware. The OAuth middleware uses the verified client name for tokens issued after the owner's passkey sign-in and the `service:`-prefixed client name for service tokens. A call made with the owner's approval therefore identifies the client. Use distinct caller names across authenticators where they represent different callers, because the server compares names without an issuer.

The public door is the optional HTTP entry point that issues OAuth tokens and verifies them before passing an MCP request to boxxy. It owns the authorization database and exposes enrollment, client management and grant revocation through an administrator interface supplied to the installation. A revoked grant stops its token from verifying. Service clients exchange a secret for an access token. The door accepts secret digests and refuses static bearer tokens in the service client configuration, so the clients keep the secrets they use to sign in. A valid reload replaces the client set, including when it is empty. If the installation configures a service client file, a missing or invalid file prevents startup. During a reload, it leaves the current set in place.

## Read and write scopes

The contract assigns a procedure its effect, either `read` or `write`. The OAuth middleware verifies a bearer when one is present and the call has no caller yet. When it authenticates a call, it requires the scope that matches the effect. Keep the effect accurate when a procedure starts changing boxxy state, because the same contract classification governs the procedure through RPC and MCP.

The public door's token check admits the MCP request. A credential the middleware does not recognize leaves the call available for another authenticator. When the OAuth middleware names the caller, a scope mismatch stops the chain with the client name available for the refusal record. Both built-in authenticators leave an existing caller in place, and the fixed-token middleware attaches no scope. Let the OAuth middleware name OAuth callers so it checks their scopes. If access depends on the item or run, check the caller and the target together before continuing. The target summarizes fields from the parsed input, so use a procedure when the policy needs stored facts about that target.

The draft store uses the caller name to select drafts for listing and to check which draft the caller can file a try on. Filing against another caller's draft returns `draft_not_found`, like an expired or unknown draft. This check belongs to the procedure and applies even after middleware has granted write access. For a filed try, `try.get` looks up the try by ID and relies on middleware for access.

## Delegated calls

Middleware can call a served procedure through a typed client. The client takes the caller at the point middleware obtains it, or takes a name that middleware supplies. A validated call within the depth limit carries the original HTTP request and starts at the beginning of the chain. If the call reaches a built-in authenticator with a caller, the authenticator leaves it in place and skips any scope check. Policy middleware can still refuse the delegated call. Enforce limits on delegation in trusted middleware when the OAuth middleware skips its scope check. The server refuses validated calls beyond four levels of delegation before running middleware.

Refuse before continuing the chain. When middleware returns an answer after calling the continuation, the server uses the continuation's answer. Reusing the continuation gives the same answer, and invoking it for the first time after the chain receives the middleware's answer cannot start the procedure. Middleware can inspect success or a declared error and make a separate call in response. Use the typed client for that work so the follow-up has its own access check and result.

## Refusal records

For a middleware refusal, a call beyond the depth limit or a chain that ends without a caller, the server returns `call_refused` only after writing one `call.refused` fact in its own transaction. The fact records the procedure, its target, the caller if known and the reason. The refused procedure never runs. A delegated call that already ran has its own result.

A request that the public door rejects never reaches the chain. The door checks `Host` and, on `POST`, `Origin` against the configured values and explicitly allowed loopback addresses. Look in the door's security log for bearer rejections. A procedure that ran can return its own declared error, such as `draft_not_found`.
