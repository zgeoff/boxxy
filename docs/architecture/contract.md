# The API contract

boxxy's API is one oRPC contract in the contract lib, `@boxxy/contract`, with one procedure for each
command a person or an agent runs. The server serves the contract, and the CLI and the MCP tools are
generated from it, so a call has the same input, output and errors whichever way it arrives. The
contract holds no handler: it states each procedure's schemas, whether the call changes state, and
the errors it may answer. Everything else follows from that one source: middleware decides on a call
by the procedure's name and effect, and a caller branches on an error's code.

Read [Developing a deployment](../design/boxxy/dev-loop.md#commands) for the commands and what each
one does, [plug-ins](../design/boxxy/plugins.md#middleware) for the middleware that reads the
contract, and [the facts](./facts.md) for the fact types whose fields some outputs reuse.

## Procedure names

A procedure's name is its dotted path in the contract, such as `item.send` or `draft.put`, and the
generated CLI turns the path into the command's words, such as `boxxy item send`. Middleware in a
server install matches on these names, so renaming a procedure silently stops a rule that guards it.
Add a procedure under a new name instead, and give it its own row in the procedure table,
`procedures`, which middleware reads by name.

`boxxy plan`, `boxxy why` and `boxxy try` are shorter than the paths of their procedures,
`deployment.plan`, `item.why` and `try.file`. The generator names them `boxxy deployment plan`,
`boxxy item why` and `boxxy try file`, so [the CLI](./cli.md#the-command-tree) names the first two
itself, and runs `boxxy try` as `boxxy try file`.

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
the error's family a default, so a server that throws the error with no data still sends both, and
oRPC still counts the error as declared. Declare each error in the table of declared errors,
`declaredErrors`, with a default `next` that runs as written, such as `boxxy check` for
`draft_refused` or `boxxy draft list` for `draft_limit_reached`. The contract's tests throw every
error each procedure declares with no data, and fail when oRPC counts it as undeclared or its `next`
is not a `boxxy` command.

The CLI generator, `@zgeoff/orpc-cli`, reads no family: it exits with 1 for every declared error.
[The CLI](./cli.md#errors) maps each family to its exit code itself.

## Tool names and descriptions

Each procedure's metadata holds its MCP tool's name, such as `boxxy_item_file`, and a description
written for the model that calls it. The MCP tools and the generated CLI's help both show that
description. Write each description in the table of tool descriptions, `toolDescriptions`, by the
[tool description rules](https://github.com/zgeoff/skills/blob/main/skills/code-style/references/tool-descriptions.md).
Write `null` for a procedure that the server refuses on every call, such as `deployment.plan`: the
procedure then gets no tool metadata, and the server serves no MCP tool for it. The contract writes
the metadata under the key `@orpc/mcp` reads, without importing `@orpc/mcp`, so a caller of the
contract never installs the MCP server SDK. A test reads each tool through `@orpc/mcp`, and fails
when the key moves.

## The snapshot

`libs/contract/contract.json` holds the whole contract as JSON: each procedure's metadata, the JSON
Schema of its input and output, and each declared error. A pull request that changes the contract
shows the change in that file's diff. After you change the contract, run `bun run render:contract`
to write the file again. The test beside the render script fails when the committed file differs
from the contract.

## Local-only procedures

`build` and `check` carry a local-only mark: the CLI runs them on the working tree, and the server
serves no handler for them. The CLI generator, `@zgeoff/orpc-cli`, has no local-only mark of its own
and gives every procedure a command that calls the server. So [the CLI](./cli.md#the-command-tree)
hides the generated `build` and `check` commands, and adds its own that call the build function.

## Changing a procedure

An agent image pins a CLI binary, and a server deploy can run ahead of it. Change a procedure that
an agent calls from a session only by addition: add an optional input field, an output field or a
declared error, and never remove or narrow one.

Several outputs carry a shape another part owns, such as a flow's verdict or a check's fault. The
contract types these as an object with a `kind` and keeps every other field, so the owning part can
add fields without a change here.
