# The API contract

boxxy's API is one oRPC contract in the contract lib, `@boxxy/contract`, with one procedure for each
command a person or an agent runs. The server serves the contract, and the CLI and the MCP tools are
generated from it, so a call has the same input, output and errors whichever way it arrives. The
contract holds no handler: it states each procedure's schemas, whether the call changes state, and
the errors it may answer. Everything else follows from that one source: middleware decides on a call
by the procedure's name and effect, and a caller branches on an error's code.

[Developing a deployment](../design/boxxy/dev-loop.md#commands) designs the commands and what each
one does, [plug-ins](../design/boxxy/plugins.md#middleware) designs the middleware that reads the
contract, and [the facts](./facts.md) own the fact types whose fields some outputs reuse.

## Procedure names

A procedure's name is its dotted path in the contract, such as `item.send` or `draft.put`, and the
generated CLI turns the path into the command's words, such as `boxxy item send`. Middleware in a
server install matches on these names, so renaming a procedure silently stops a rule that guards it.
Add a procedure under a new name instead, and give it its own row in the procedure table,
`procedures`, which middleware reads by name.

Two commands are shorter than their procedure's path: `boxxy plan` runs `deployment.plan`, and
`boxxy why` runs `item.why`. The generator names them `boxxy deployment plan` and `boxxy item why`,
so a CLI built from the contract must name those two commands itself.

## Effects

Each procedure's `effect` is `write` when the call changes state, and `read` otherwise. Middleware
reads it to refuse a write to a caller that may only read, so a procedure that writes a fact needs
`write`, even when its output looks like a read. The effect sits in the procedure table and on the
procedure's own metadata, and the contract builds the metadata from the table, so the two can't
disagree.

## Declared errors

A refusal is a declared error, never an output: the server answers with the error's code, a
one-sentence message and `next`, a command the caller can run as written. Every procedure declares
`call_refused`, because middleware can refuse any call. Each error's data schema gives `next` and
the error's family a default, so a server that throws the error with no data still sends both in the
error's data. Declare each error in the table of declared errors, `declaredErrors`, with a default
`next` that runs as written, such as `boxxy check`: the contract's tests fail on an entry of that
table whose `next` is not a `boxxy` command.

## Local-only procedures

`build` and `check` carry a local-only mark: the CLI runs them on the working tree, and the server
serves no handler for them. The CLI generator, `@zgeoff/orpc-cli`, has no local-only mark of its own
and gives every procedure a command that calls the server. So a CLI built from the contract must
hide the generated `build` and `check` commands, and add its own that call the build function.

## Changing a procedure

An agent image pins a CLI binary, and a server deploy can run ahead of it. Change a procedure that
an agent calls from a session only by addition: add an optional input field, an output field or a
declared error, and never remove or narrow one.

Several outputs carry a shape another part owns, such as a flow's verdict or a check's fault. The
contract types these as an object with a `kind` and keeps every other field, so the owning part can
add fields without a change here.
