# The server

The server is a library, `@boxxy/server`, that an owner's server install starts once with every part
it picks: the store, the bundler, the middleware and the plug-ins. boxxy has no idea of a person or
a permission of its own, so the install's middleware names the caller of each call and decides what
that caller may do. The server refuses any call that leaves the middleware with no caller, and
records each refusal in the record. The server serves `versions.put` and `draft.put`, and runs no
claim or attempt loop.

```mermaid
flowchart LR
  request[HTTP request] --> chain[the install's middleware, in order]
  chain -->|"a caller named"| procedure[the procedure]
  chain -->|"refused"| fact["call.refused fact"]
  procedure --> versions[the versions put]
  procedure -->|"declared error or output"| chain
  outbox[(the outbox)] --> sender[the sink sender] --> sinks[each plug-in's sinks]
```

A server install is the owner's entry that calls `startServer`. A plug-in's `/server` entry gives
the server the code behind the plug-in's declaration: a host for each worker, a body for each
function, a port for each reporter, and its sinks. The server's `fn` worker runs each function in
the server's process, and copies the outcome, the value and the `touched` ids the function returns
into the attempt's reading. It keeps each reading in memory, so a restart loses every running
function, and its attempt reads `gone`.

A plug-in's `processes` holds the body of each process the server runs, by process name, whichever
plug-in declares the process. The process worker's plug-in holds every one, because its `proc`
worker runs them all. Read [the process worker](./worker-process.md#the-server-install).

Read [the contract](./contract.md) for the procedures and their declared errors,
[versions](./versions.md) for the put, [dispatch](./dispatch.md#the-outbox) for the outbox, and
[the plug-ins design](../design/boxxy/plugins.md) for the parts not built yet, such as feeds and the
end of a try.

## Start-up

`startServer` throws before it listens when the middleware list is empty, when a worker, function,
reporter or sink name is declared twice, by one plug-in or by two, or when a plug-in declares a
worker, function or reporter it gives no code for. The error names every fault at once, so the owner
fixes the install in one pass.

A version's check takes the names the plug-ins host as the installed ones, so a recipe on a worker
that no plug-in hosts fails the put with `unknown-worker`. A recipe on a process fails it with
`unknown-process` unless a plug-in that hosts `proc` holds the process in its `processes`. Start-up
never compares a plug-in's declared processes with the bodies, because the body of a tool's process
sits in another plug-in's `processes`. When the server stops, it stops every evaluator child process
it started.

## The middleware chain

Each call runs through the middleware in the install's order, and the procedure runs at the end of
the chain. The chain works by these rules:

- The end of the chain refuses a call that no middleware named a caller for, with the reason
  `no caller`, so the server refuses every call when the install has no authentication middleware.
- A middleware refuses only before it calls `next()`. Once `next()` ran, the call's answer is the
  one `next()` gave, whatever the middleware returns, so no middleware can turn a write that
  happened into a refusal. A middleware that answers anything but a refusal without calling `next()`
  throws, and the caller gets an undeclared error.
- `next()` runs the rest of the chain once. A second call gets the first answer, so the procedure
  runs at most once per call. A `next()` first called after its middleware answered gets a refusal,
  so work a middleware defers past its own answer never runs the procedure.
- `call.boxxy` and `call.as(name)` call the same server in the process, and each such call runs
  through the whole chain. The call starts with the caller its client gave, `call.caller` for
  `call.boxxy` and the name for `call.as`. Write an authentication middleware to leave a set caller
  as it is, so the call keeps that caller. A call more than 4 deep is refused with the reason
  `too deep` before any middleware runs, so a middleware that calls the procedure it guards can't
  loop.

## Authentication

Put one or both of boxxy's authentication middleware at the head of the install's list. Each reads
the bearer token in the call's `Authorization` header, which the CLI sends from `BOXXY_TOKEN`:

- `tokenAuth`, from `@boxxy/auth-token` and re-exported by `@boxxy/server/adapters`, takes each
  caller's name and its token, and names the caller whose token the call sends. Give each caller its
  own token, each agent included, so `by` on a fact tells an agent from the owner. `tokenAuth`
  throws when two callers share a token.
- `door.middleware`, from the public door of `@boxxy/auth-oauth`, names the caller of a call whose
  token the door issued, as the name the owner gave the client. It refuses a call whose effect the
  token holds no scope for, so a token that holds only `read` gets a `write` call refused with the
  reason `the token holds no write scope`. The `call.refused` fact names the client as the caller.

Each passes on a call whose token it doesn't know, so a later middleware can name the caller. Each
leaves a call whose caller is already set as it is, so a call made through `call.boxxy` or
`call.as(name)` keeps its caller, and the door's scopes never gate it. Neither package depends on
`@boxxy/server`: each declares only the part of the call it reads.

## Refusals in the record

The server writes one `call.refused` fact for a refused call, in a transaction of its own, after the
chain answers. The procedure never ran, so the refusal changes nothing else. When a call made
through a client is refused, the server writes the fact for that call alone. Its error reaches the
middleware that made it, and the outer call ends with the same error unless that middleware catches
it.

The fact's `version` is the hash of the version the last passing put made live. Versions live only
in the server's memory, so `version` is empty until the first passing put after the server starts.

## Puts

`versions.put` answers a put's faults with the declared error `version_refused`. The contract's
errors carry no list, so the error's message holds every fault as JSON, for an agent to read.
`draft.put` answers every draft with `draft_refused`. Read [the put](./versions.md#the-put) for why
the put refuses every draft.

## Sinks

The sink sender sends the outbox to every sink of every plug-in, one pass at a time, each pass one
interval after the last ends. The outbox keeps no memory of a refusal, and sends a refused batch
again on the next call. So the sender remembers each sink that answered `refused-batch` or
`refused-sink`, and sends it nothing more until the server starts again. After a restart, the sender
sends the refused batch again.

The server logs each refusal to stderr. It also logs the reason a sink answers `retry`, and logs it
again only after the reason changes or the sink takes a batch, so a sink stuck on one batch shows in
the log without a line for every pass.
