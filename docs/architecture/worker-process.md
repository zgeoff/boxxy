# The process worker

The process worker runs a step as one command, such as a linter or a test suite, in a fresh git
worktree of the run's repo, or in an empty folder when the run names no repo, and hands what the
command left to the tool's own parsing, which returns the step's outcome. The plug-in for the tool
owns both the command and the parsing, so boxxy knows nothing of any tool. Every process runs
through one generic worker, `proc`, so the server install lists each tool's body in the worker's
configuration. The running commands live only in the server's memory, so a restart loses each one,
and the attempt reads `gone`.

```mermaid
flowchart LR
  start[start] --> parse[parse settings]
  parse --> tree[worktree at the start commit]
  tree --> command[the command, with its own env]
  command -->|exit| outcome["the body's outcome(folder, exit)"]
  outcome --> read[read: done or failed]
  command -->|stop| killed[killed: failed]
```

A body is a process's code: its `command`, its `env` and its `outcome`. A tool plug-in makes one
with `hostProcess`, from `@boxxy/worker-process/server`, for a handle it declares with the kit's
`defineProcess`. The body's type lives in the kit, because the server names it and never imports a
plug-in.

Read [the kit](./kit.md#functions-and-processes) for `defineProcess` and `proc`,
[dispatch](./dispatch.md#attempts) for how an attempt calls its worker,
[the SDK worker](./worker-agent-sdk.md#the-workspace) for the mirrors and worktrees this worker
shares code with, and [the facts](./facts.md#usage) for what an attempt's usage means.

| Port call | What the worker does                                                                   |
| --------- | -------------------------------------------------------------------------------------- |
| `start`   | adds a worktree at the start commit and starts the command in it                       |
| `read`    | `going` while the command runs; then `done` with the body's outcome, or `failed`       |
| `stop`    | kills the command's process group, and reads `failed` from then on; the worktree stays |
| `forget`  | kills the command's process group if it still runs, and removes the attempt's folder   |

## The server install

The install calls `workerProcess({ root, processes })` with every body from every tool plug-in's
`/server` entry. The plug-in it returns hosts the `proc` worker, and holds each body under its
process name in `processes`. The server names those processes to each version's check, so a recipe
whose process the list leaves out fails the put with `unknown-process`. A tool plug-in's own
`/server` entry gives no `processes`. When the install forgets a body, the put of the first version
that runs it fails with `unknown-process`, and the owner adds the body to the list. When two bodies
in the list share a process name, `workerProcess` throws, so the server doesn't start.

Give `root` a folder that no other plug-in uses. Each plug-in queues its own fetches into a repo's
mirror, so two plug-ins on one `root` can fetch into one mirror at once.

## The command

The worker parses the recipe's settings with the process's settings schema, then calls `command` for
the argv. It passes the run's input as the engine stored it, already the output of the step's input
schema, so a schema's transform runs once. A start that throws, such as on settings the schema
refuses, a failed clone or a command that can't be found, refuses the attempt with the thrown
message.

The command's environment is what `env` returns for the attempt's try, and nothing of the server's,
so a credential reaches only the command whose body names it. Bun looks up the command's first
argument on that environment's `PATH`, and on the server's `PATH` when the environment sets none. So
give each command an absolute path or a `PATH`.

The command's stdin is closed. The worker hands `outcome` the exit code, the whole stdout and stderr
as text, and the folder, so `outcome` can read a report the command wrote there. A command never
continues another run's attempt. A command that a signal ends, other than through `stop`, fails the
attempt with the signal's name, because it has no exit code to parse. An `outcome` that throws fails
the attempt with its message. The worker reads the result that `outcome` returns as the attempt's
outcome and value, and the step's outcome schema doesn't check it there.

The command runs in its own process group. `stop` sends the group `SIGKILL`, so every process the
command started ends with it, and the attempt reads `failed` at once. The worker never calls
`outcome` for a stopped command. When the command exits on its own, the worker kills what is left of
its group before it reads the output, so a process the command left behind can't hold the attempt
`going`.

## The worktree

The worker uses the SDK worker's mirror and worktree code. It keeps one bare mirror per repo under
`root/mirrors`, fetched with the server's own git credentials, and adds each attempt's worktree
under `root/worktrees/<attempt id>`. The worktree starts at the head of the run's `repo` default
branch after a fetch, or at the `startCommit` that a rerun's `rerun` bag carries. A start's
`recorded` bag holds `repo` and `startCommit`, so a rerun starts from the same commit. A run whose
fields hold no `repo` gets an empty folder and records neither. The worker refuses a start whose
repo is not an `owner/name` pair, because the repo becomes a path under `root`.

`forget` removes the attempt's folder. A start sent again after a restart removes what the first
start left, then adds the worktree again.

## Usage

The `usage` that `outcome` returns becomes the attempt's usage, such as the models that a review
tool called. When `outcome` returns none, the usage reads `unavailable`. A command that is still
going, a stopped one and a failed one each read `unavailable` too.
