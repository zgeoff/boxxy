# The server

The server is a library, `@boxxy/server`, that an owner's server install starts once with every part
it picks: the store, the bundler, the middleware and the plug-ins. boxxy has no idea of a person or
a permission of its own, so the install's middleware names the caller of each call and decides what
that caller may do. The server refuses any call that leaves the middleware with no caller, and
records each refusal in the record. The server serves every procedure of the contract but the
local-only `build` and `check`, and runs dispatch's loop and the outbox's sender in its own process.

```mermaid
flowchart LR
  request[HTTP request] --> chain[the install's middleware, in order]
  tool[MCP tool call, through the public door] --> chain
  chain -->|"a caller named"| procedure[the procedure]
  chain -->|"refused"| fact["call.refused fact"]
  procedure --> versions[versions and their evaluators]
  procedure --> store[(the store)]
  procedure -->|"declared error or output"| chain
  loop[dispatch's loop] <--> store
  loop <--> workers[each plug-in's workers, and fn]
  store -->|"the outbox"| sender[the outbox's sender]
  sender --> sinks[each plug-in's sinks]
  sender --> reporters[each plug-in's reporters]
```

A server install is the owner's entry that calls `startServer`. A plug-in's `/server` entry gives
the server the code behind the plug-in's declaration: a host for each worker, a body for each
function, a port for each reporter, its sinks, and an `endTry` that removes what its workers wrote
for a try. The server's `fn` worker runs each function in the server's process, and copies the
outcome, the value and the `touched` ids the function returns into the attempt's reading. It hands
each function the `timeoutMinutes` of its attempt's recipe, as the version the attempt was claimed
under sets it. It keeps each reading in memory, so a restart loses every running function, and its
attempt reads `gone`.

List each process body by name in the process worker plug-in's `processes`, whichever plug-in
declares the process, because that plug-in's `proc` worker runs every body. Read
[the process worker](./worker-process.md#the-server-install).

Read [the contract](./contract.md) for the procedures and their declared errors,
[versions](./versions.md) for the put, [dispatch](./dispatch.md#the-outbox) for the outbox, and
[the plug-ins design](../design/boxxy/plugins.md) for the parts not built yet, such as feeds.

## Start-up

`startServer` throws before it listens when the middleware list is empty, when a worker, function,
reporter or sink name is declared twice, by one plug-in or by two, or when a plug-in declares a
worker, function or reporter it gives no code for. The error names every fault at once, so the owner
fixes the install in one pass.

A version's check takes the names the plug-ins host as the installed ones, so a recipe on a worker
that no plug-in hosts fails the put with `unknown-worker`. The server fails the put with
`unknown-process` when a recipe runs a process that no plug-in hosting `proc` holds in its
`processes`. Start-up never compares a plug-in's declared processes with the bodies, because the
tool plug-in declares the process and the process worker plug-in holds its body. When the server
stops, it stops every evaluator child process it started.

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

To write a middleware of your own that trusts the door's tokens, call `door.verifyToken(token)`. It
answers who holds a token the door issued: `passkey` for a grant the owner approved with a passkey,
or `service` for a service client of the service-token file, with the client's name and the token's
scopes. It answers null for a token the door never issued, or one that expired or was revoked.

## MCP tools

The server serves one MCP tool for each procedure it serves that has tool metadata in the contract,
such as `boxxy_item_file`, with the name and description from that metadata. A model never sees
`deployment.plan`, which has no tool metadata. Give the public door the running server's `serveMCP`
as its `serveMCP` option. Read [`@boxxy/auth-oauth`](../../adapters/auth-oauth/README.md) for the
door's other options and its scopes. Build the door before the server, because the server's
middleware list holds `door.middleware`, and hand the door a function that waits for the server:

```ts
const started = Promise.withResolvers<RunningServer>();

const door = await createPublicDoor({
  ...doorOptions,
  serveMCP: async (request, authInfo) => {
    const server = await started.promise;

    return server.serveMCP(request, authInfo);
  },
});

started.resolve(await startServer({ ...parts, middleware: [door.middleware] }));
```

A tool call runs the procedure through the same middleware chain as a call to `/rpc`, with the MCP
request's own `Authorization` header, so `door.middleware` names the caller and refuses a call whose
effect the token holds no scope for. A refused tool call writes `call.refused` and answers an MCP
tool error that holds the reason. A declared error answers a tool error too, with its code and
message. The server serves MCP only through `serveMCP`: its own listener serves `/rpc` alone. When
the server stops, it waits for each tool call already running, and refuses a tool call that starts
later with `SERVICE_UNAVAILABLE`, even one whose request arrived before the stop.

## Refusals in the record

The server writes one `call.refused` fact for a refused call, in a transaction of its own, after the
chain answers. The procedure never ran, so the refusal changes nothing else. When a call made
through a client is refused, the server writes the fact for that call alone. Its error reaches the
middleware that made it, and the outer call ends with the same error unless that middleware catches
it.

The fact's `version` is the hash of the version the last passing put made live. Versions live only
in the server's memory, so `version` is empty until the first passing put after the server starts.

## Puts

`versions.put` answers a put's faults with the declared error `version_refused`, and `draft.put`
answers them with `draft_refused`. The contract's errors carry no list, so the error's message holds
every fault as JSON, for an agent to read.

The server refuses every call to `deployment.plan` with `draft_refused`, whatever the configuration
says about drafts, because it evaluates no working tree's flows. The message names the plan, and
`next` is `boxxy draft put --help`.

## Drafts and tries

A draft is code nobody reviewed, so the server refuses every draft until you set
`drafts: 'accepted'` in the server install's configuration. Set it only once the host denies each
evaluator the network and every file but its bundle: the server adds no such sandbox itself, and
[the versions design](../design/boxxy/versions.md#open-questions) holds the open question of how a
host does it. While the configuration refuses drafts, `draft.put` answers `draft_refused`, and
`try.file` answers `draft_not_found`, because the server holds no draft.

Once the configuration accepts drafts:

- `draft.put` puts the files as a version beside the live one, checked against the live version's
  contracts, and never makes it live. It answers the caller's own draft of that version when the
  caller holds one that has not expired, so a second put of the same files makes no second draft.
  When the server already holds its limit of drafts that have not expired, `draft.put` answers
  `draft_limit_reached` before it builds the files, so it loads no version. It refuses even files
  that the caller already holds a draft of, so find that draft with `draft.list`. A draft's lifetime
  and the draft limit are in [`constants.ts`](../../apps/server/src/constants.ts). An expired draft
  stops counting, but its version and evaluator stay loaded until the server restarts.
- `draft.list` answers the caller's own drafts that have not expired.
- `try.file` files a new item of the type on the caller's own draft, under the key `try/<try id>`,
  with a new try id, and the item runs on the draft's version. Each attempt of a try item passes the
  try's id to its worker. Read each plug-in's doc for how its worker keeps its writes to the try.
- `try.file` with `from` and `at` files a copy of the past item `from` in the same way. Read
  [Copies](#copies) for what the copy holds and when the server refuses it.
- `try.get` answers what `try.file` filed, the try item's state, and each run the try item settled.
  For each key the past item settled too, it adds the past run beside it.
- A try item stays on its draft's version, because no call moves an item to another version. It
  takes real seats and counts in the live version's limits, as every item does, and each fact about
  it is marked as about a try, as [the envelope](./facts.md#the-envelope) says.

### Copies

A copy holds the past item's history up to the first claim under `at`, and nothing after it. An
attempt's history entry lands when the attempt settles, so the store keeps each attempt's history
sequence at its claim, and the copy cuts there. The store copies those entries into the try item and
marks each one copied. A copied entry keeps the past entry's facts, so the server writes no second
fact for it, and the try's usage counts only the try's own runs. When the past item is itself a try
item, each copied filing key drops that try's scope, so the draft's flow reads an item it filed
before `at` as ended.

Like a fresh try, a copy needs the live version, so after a restart the server refuses it until the
deployment commit is put again. Before it files the copy, the server evaluates the draft's flow over
the copied history. It files nothing and refuses the copy in these cases:

| Case                                                                                          | Error                |
| --------------------------------------------------------------------------------------------- | -------------------- |
| The store holds no item `from`.                                                               | `item_not_found`     |
| `from` never ran `at`.                                                                        | `try_key_not_wanted` |
| The draft's item type refuses the past item's fields.                                         | `fields_refused`     |
| The draft's flow starts no run under `at` after the history, or cancels it, or ends the item. | `try_key_not_wanted` |
| The run under `at` continues another run's session.                                           | `try_key_continues`  |

A kept session holds files that no record carries, so a copy can't start a second run from the same
place. The `next` of `try_key_continues` names the first key of the chain, such as
`boxxy try --draft d_7c1e --from item-412 --at build/1`. The server finds it by evaluating the flow
over the history before each continued key, and stops at a key it meets twice. A later run of the
copy can continue a run that the copy holds only from the past item's history. The refresh then
holds the try item, with a reason that names both keys, and starts no run, not even the run under
`at` when the same evaluation wants it.

The store keeps the copy on the item's row, so a restart keeps it. The run under `at` gets the bag
that the past item's attempt under `at` recorded as its `rerun`, such as the agent worker's start
commit. Every other run starts with no `rerun`.

`try.get` takes each key's newest settled attempt, in the order the attempts settled:

- A run's outcome is the attempt's outcome when it ended done, and the kind of its end otherwise,
  such as `cancelled`.
- Its minutes run from its start, or from its claim when no start was recorded, to its settle, to a
  tenth of a minute.
- Its usage is the usage its settle recorded, `unavailable` included.
- Its input is the step input its claim recorded.
- A compared run lists the paths where the two values differ, with `''` for a whole value that
  differs. The empty name, or a name that holds a dot, a bracket or a quote, is written in brackets,
  such as `["a.b"]`.

When a draft expires, the server's draft expiry loop writes the expiry of each try filed on the
draft, in one store transaction, at the loop's next pass. The loop runs on dispatch's interval. A
try filed as its draft expires gets its expiry at the pass after its filing. The loop leaves an item
on another draft, or on `live`, as it is.

Each open item of the try, including each item that a try item's flow filed, holds with the reason
`draft expired`, and each of its runs still going is cancelled, with `by: 'draft-expired'`. The item
stays open and wants no run. [The refresh](./items.md#the-refresh-loop) never evaluates it again,
even after a restart, so a message or an edit moves nothing. Dispatch stops each cancelled attempt
through its worker at the attempt's next tick. The server calls no `endTry` when the item holds, so
close the item to end its try.

When the item that `try.file` filed ends, by its flow or by `item.close`, the server waits until
dispatch has stopped each of the item's attempts through its worker. Then it calls each plug-in's
`endTry` with the try's id, so each plug-in removes what its workers wrote for the try. A worker's
stop returns once it asks the run to stop, so a write that the run already started, such as a push,
can land after the call. A `run.cancel` that leaves the item open ends no try, and an item that the
try item's flow filed can still write after the call. Close a pull request or delete a branch that
lands after the call by hand. A plug-in whose `endTry` throws is called again on the next pass, and
holds up no other plug-in.

The server keeps its drafts and the tries it ends in memory, as it keeps its versions. After a
restart it holds no draft, writes no expiry for a draft put before the restart, and calls no
`endTry` for a try filed before the restart. Close that try's pull requests and delete its branches
by hand.

## Items and runs

The item and run calls go through [dispatch's item calls](./items.md#filing-editing-and-ending) and
its [cancels and retries](./dispatch.md#cancels-and-retries). The server records the caller that the
middleware named as `filedBy.who` on `item.filed`, `by` on `message.received` and `by` on
`run.retried`.

- `item.file` takes the same filing that a source returns, and routes the item in the live version.
  The caller picks the item's key, and `item.file` answers `filed: false` under a key the store
  already holds. When the route refuses the fields, `item.file` answers `fields_refused`.
- `item.send` answers `message_unknown` when the contracts of the item's version hold no such
  message for the item's flow, and `message_refused` when that version's schema refuses the value or
  turns it into a value that isn't JSON, such as a `Map` or a `BigInt`. Either refusal writes
  nothing. The history keeps the value as the schema parsed it, defaults filled, because the flow
  reads the message from the history unparsed.
- `item.edit` parses new fields with the item type's schema in the item's version before it writes,
  and answers `fields_refused` for fields the schema refuses.
- `item.why` reads the item's stored evaluation, and each of its runs: a wanted run with its pool,
  the fresh runs that pool's claim takes first and each full limit that counts it; a key with an
  attempt going; and the used-up key the stored verdict holds on. It evaluates nothing. For an item
  with no stored evaluation yet, `item.why` answers an empty `version`, the item's cause as
  `trigger`, and `waiting`.
- `history.pull` answers the item as a flow reads it, with an empty body for an item filed with
  none, and its history entries in order.

A call that needs a version the server doesn't keep fails with `SERVICE_UNAVAILABLE`, an error the
contract doesn't declare. Versions live only in the server's memory, so after a restart `item.file`
under a new key, `item.send`, `item.edit`, `item.close`, `run.retry` and `run.cancel` fail until a
put makes a version live. Each fact they write names the live version, and a fact that named none
would hold every reporter's cursor before it for good. A put of the same files gives the same hash,
so a pinned item finds its version again too.

`run.retry` answers `key_not_used_up` unless the item's stored verdict holds on the key, and for a
key that an earlier retry reopened since that verdict. The verdict names only the first used-up key
in the flow's order, so retry a second used-up key after the first. A second `run.cancel` of an
attempt that is stopping answers as the first did, and writes nothing.

## Dispatch's loop

Dispatch's loop runs one pass at a time, each pass a short interval after the last ends. A pass runs
[the refresh](./items.md#the-refresh-loop) with the live version, claims runs until
[the claim](./dispatch.md#the-claim) takes none, then gives each open attempt one
[tick](./dispatch.md#attempts). The claim reads the live version's limits and pools. The server logs
a failed refresh, claim or tick to stderr, and the pass goes on, so one item holds up no other.

The pass builds each start request from the version the attempt was claimed under, with
`buildStartRequest` from dispatch. The request's `outcomes` wraps the step's draft-07 outcome
schemas from the version's [manifest](./versions.md#the-put) in a draft-07 object whose one required
property is `result`.

The worker of a recipe that runs a function on `fn` is the server's `fn` worker, and its plug-in is
the plug-in that hosts the recipe's function. Every other worker's plug-in is the plug-in that hosts
it, including an ordinary worker a plug-in names `fn`. The claim writes that plug-in's settings into
`attempt.claimed`, and the tick passes them to the start.

After the server starts, a pass refreshes and claims nothing until a put makes a version live. A
pass leaves an attempt whose version the server no longer keeps where it is, until a put loads that
version again.

## The outbox's sender

The outbox's sender runs one pass at a time, each pass one interval after the last ends. A pass
sends a batch to every sink of every plug-in, then offers every reporter of every plug-in the facts
after its cursor. The outbox keeps no memory of a refusal, and sends a refused batch or fact again
on the next call. So the sender remembers each sink that answered `refused-batch` or `refused-sink`,
and each reporter that answered `refused`, and sends it nothing more until the server starts again.
After a restart, the sender sends the refused batch or fact again. A sink that throws holds up no
other sink and no reporter, whatever value it throws, and its cursor stays where it was. Unlike a
`retry` answer, a throw marks no batch, so the next pass sends the facts after the sink's cursor,
with any fact written since added.

The sender reads a fact's bindings from the version the fact's item runs on. When the server no
longer keeps that version, the reporter's cursor stays before the fact, and the next pass offers it
again.

The server logs each refusal to stderr. It also logs the reason a sink or a reporter can't take its
facts, and logs it again only after the reason changes or the sink or reporter takes them, so a sink
or a reporter stuck on one fact shows in the log without a line for every pass.
