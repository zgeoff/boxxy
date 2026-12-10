# The process worker

The process worker runs a step as one command, such as a linter or a test suite, in a fresh git
worktree of the run's repo, or in an empty folder when the run names no repo. The tool's plug-in
gives the command, and turns its exit code, its output and any report it wrote into the step's
outcome, so boxxy knows nothing of any tool. One generic worker, `proc`, runs every process, so list
each tool's body in the server install's configuration of that worker. The worker keeps the running
commands only in the server's memory, so after a restart their attempts read `gone`.

```mermaid
flowchart LR
  start[start] --> parse[parse settings]
  parse --> tree[worktree at the start commit]
  tree --> command[the command, with its own env]
  command -->|exit| outcome["the body's outcome(folder, exit)"]
  outcome --> read[read: done or failed]
  command -->|stop| killed[killed: failed]
```

A process body gives the `command`, the `env` and the `outcome`. In a tool plug-in, declare the
handle with the kit's `defineProcess`, then give its body with `hostProcess` from
`@boxxy/worker-process/server`. The body's type lives in the kit, because the server names it and
never imports a plug-in.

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

In the server install, call `workerProcess({ root, processes })` with every process body from the
tool plug-ins' `/server` entries. The plug-in it returns hosts `proc`, and holds each body under its
process name in `processes`. Leave `processes` unset on the tool plug-ins themselves. The server
checks each version's recipes against those process names, so when a put fails with
`unknown-process`, add the missing body to the list. List each process name once: `workerProcess`
throws on a duplicate, and the server doesn't start.

Give `root` a folder that no other plug-in uses. Each plug-in queues its own fetches into a repo's
mirror, so two plug-ins on one `root` can fetch into one mirror at once.

## The command

The worker parses the recipe's settings with the process's settings schema, then calls `command` for
the argv. It passes the run's input as the engine stored it, already the output of the step's input
schema, so a schema's transform runs once. When start throws, the worker refuses the attempt with
the error's message. Start throws on settings the schema refuses, on a failed clone, and on a
command the worker can't find.

The worker sets the command's environment to exactly what `env` returns for the attempt's try, so a
command gets a credential only when its body gives it. Bun looks up the command on the server's
`PATH` when `env` sets none, so give each command an absolute path or set `PATH` in `env`.

The worker closes the command's stdin. It passes `outcome` the exit code, all of stdout and stderr
as text, and the folder, so `outcome` can read a report the command wrote there. A command never
continues another run's attempt. When a signal other than `stop` ends the command, the worker fails
the attempt with the signal's name, because there is no exit code to parse. When `outcome` throws,
the worker fails the attempt with the error's message. The worker takes the outcome and value that
`outcome` returns without checking them against the step's outcome schema.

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

Return the attempt's usage from `outcome`, such as the models that a review tool called. The usage
reads `unavailable` when `outcome` returns none, and while the command runs, after `stop`, and when
the attempt fails.
