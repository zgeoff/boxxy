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
function, a port for each reporter, and its sinks.

Read [the contract](./contract.md) for the procedures and their declared errors,
[versions](./versions.md) for the put, [dispatch](./dispatch.md#the-outbox) for the outbox, and
[the plug-ins design](../design/boxxy/plugins.md) for the parts not built yet, such as processes,
feeds and the end of a try.

## Start-up

`startServer` throws before it listens when the middleware list is empty, when two plug-ins declare
one worker, function, reporter or sink name, or when a plug-in declares a worker, function or
reporter it gives no code for. The error names every part that refused at once, so the owner fixes
the install in one pass.

The names the plug-ins host are what a version's check takes as installed, so a recipe on a worker
that no plug-in hosts fails the put with `unknown-worker`. The server starts one evaluator child
process per version it keeps, and stops each one when the server stops.

## The middleware chain

Each call runs through the middleware in the install's order, and the procedure runs at the end of
the chain. These rules hold the chain:

- The end of the chain refuses a call that no middleware named a caller for, with the reason
  `no caller`, so a missing authentication middleware refuses every call instead of letting them
  through.
- A middleware refuses only before it calls `next()`. Once `next()` ran, the call's answer is the
  one `next()` gave, whatever the middleware returns, so no middleware can turn a write that
  happened into a refusal. A middleware that answers anything but a refusal without calling `next()`
  throws, and the caller gets an undeclared error.
- `next()` runs the rest of the chain once. A second call gets the first answer, so the procedure
  runs at most once per call.
- `call.boxxy` and `call.as(name)` call the same server in the process, and each such call runs
  through the whole chain. The call keeps the caller its client gave, `call.caller` for `call.boxxy`
  and the name for `call.as`, so an authentication middleware must leave a set caller as it is. A
  call more than 4 deep is refused with the reason `too deep` before any middleware runs, so a
  middleware that calls the procedure it guards can't loop.

## Refusals in the record

The server writes one `call.refused` fact for a refused call, in a transaction of its own, after the
chain answers. The procedure never ran, so the refusal changes nothing else. When a call made
through a client is refused, only that call writes the fact. Its error reaches the middleware that
made it, and the outer call ends with the same error unless that middleware catches it.

The fact's `version` is the hash of the version the last passing put made live, and empty before the
first put, because versions live only in the server's memory.

## Puts

`versions.put` answers a put's faults with the declared error `version_refused`. The contract's
errors carry no list, so the error's message holds every fault as JSON, for an agent to read.
`draft.put` answers every draft with `draft_refused`, because the put refuses every draft, as
[versions](./versions.md#the-put) says.

## Sinks

The sink sender sends the outbox to every sink of every plug-in, one pass at a time, each pass one
interval after the last ends. The outbox keeps no memory of a refusal, and sends a refused batch
again on the next call. So the sender holds each sink that refused a batch or itself, and sends it
nothing more until the server starts again. A restart sends the refused batch again.

## Functions

The `fn` worker runs each function a plug-in hosts in the server's process. It parses the attempt's
input and settings with the function's schemas, and keeps each attempt's reading in memory, so a
restart loses every running function and each one reads `gone`, which returns its attempt. A
function reports no model calls, so its usage is `unavailable`.
