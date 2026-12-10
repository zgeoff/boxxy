# The SDK worker

The SDK worker runs each agent attempt as a Claude Code session through the Claude Agent SDK, in a
git worktree of its own, and turns the session's result into the step's outcome. The agent ends its
turn with structured output that the step's outcome schema checks, so the SDK, not boxxy, re-prompts
an agent whose answer misses the schema. Everything the worker keeps between calls lives in one
folder, the `root` that the server install names. The running queries live only in the server's
memory, so a restart loses each one, and the attempt reads `gone`.

```mermaid
flowchart LR
  start[start] --> scope{agent in scope?}
  scope -->|no| refused[refused]
  scope -->|yes| tree[worktree at the start commit]
  tree --> skills[skills plug-in folder]
  skills --> query["query()"]
  query -->|result| record[session record]
  record --> read[read: done, failed or usage-limit]
```

The plug-in is `@boxxy/worker-agent-sdk`. Its declaration entry exports the `agent-session` worker
that a deployment's recipes name, and its `/server` entry exports `workerAgentSdk`, which the server
install passes its configuration. Read `src/agent-session.ts` in the package for a recipe's
settings, and `WorkerAgentSdkConfig` in `src/server/types.ts` for the server install's
configuration. In a deployment, set the skills source in the plug-in's settings, under its plug-in
name, as `{ 'worker-agent-sdk': { skills: { source: 'acme/skills', ref: '<commit>' } } }`. Read
[dispatch](./dispatch.md#attempts) for how an attempt calls its worker, and
[the facts](./facts.md#usage) for what an attempt's usage means.

| Port call | What the worker does                                                           |
| --------- | ------------------------------------------------------------------------------ |
| `start`   | adds a worktree at the start commit and calls `query()` with the options below |
| `read`    | `going` while the query runs; on its result, `done`, `failed` or `usage-limit` |
| `stop`    | aborts the query through its abort controller; the worktree stays              |
| `forget`  | removes the attempt's worktree, its plug-in folder and its session's record    |

## Agents and their scope

A recipe names an agent. In the server install's configuration, give each agent its whole
environment, the most tools a recipe may give it, and optionally the steps and repos it may run. The
server install resolves each secret before it passes the configuration, so the worker takes each
environment value as plain text and never reads a secret store. The agent's process gets that
environment and nothing of the server's, so a credential reaches only the agent whose entry names
it. Keep every value of an agent's environment out of each answer the worker gives, because a
start's `recorded` bag and a reading's reason become facts. A failed reading's reason can quote the
SDK's own error, so the worker replaces each value of the agent's environment in it with
`[redacted]`.

The worker judges an agent's scope twice. At a version's put, it refuses a recipe whose tools go
past its agent's, a recipe that names `AskUserQuestion`, a recipe for a step its agent's `steps`
leave out, and a recipe for a step in `requireListed` on an agent that lists no steps. At each
start, it checks the run's step, the recipe's tools and the run's repo against the agent's `steps`,
`tools` and `repos` and against `requireListed` again, and refuses with the reason
`agent out of scope`, because the configuration can change after the claim and only a start sees the
run's repo.

## The workspace

The worker keeps one bare repository per repo under `root/mirrors`, fetched with the server's own
git credentials, and adds each attempt's worktree under `root/worktrees/<attempt id>`. The
repository fetches the remote's branches into `refs/remotes/origin` and keeps no local branch of its
own. An agent pushes a branch from its worktree as from any clone, and reads each remote branch as
of the last fetch. A fetch never deletes a branch the agent made and has not pushed. The worktree
starts at the head of the remote's default branch, which the worker asks the remote for after each
fetch, or at the `startCommit` that a rerun's `rerun` bag carries. A run whose fields hold no `repo`
gets an empty folder. Two attempts on one repo take turns on its mirror, because two fetches into
one mirror fight over its ref locks. [The process worker](./worker-process.md#the-worktree) imports
this mirror and worktree code from the `/server` entry, so a change to it changes both workers. Keep
the code in this plug-in, because it runs git and a lib does no I/O.

Each attempt also gets a local Claude plug-in folder under `root/plugins/<attempt id>`, whose
`skills` folder holds each skill the recipe names. The worker copies the skills from `skills/<name>`
of the skills source at the deployment's pin, which it keeps checked out under `root/skills`, one
folder per pin. The pin is a full commit hash, so a checkout never goes stale. The worker reads the
pin from the start request's `pluginSettings`. Dispatch records the pin in `RanWith.inputs` at
[the claim](./dispatch.md#the-claim). Read [versions](./versions.md#the-put) for where those
settings come from.

A repo, a skills source and a skill name each become a path under `root`, so the worker checks each
one before it touches the disk. It refuses a start whose repo or skills source is not an
`owner/name` pair, or whose skill name is not a single folder name.

In the recipe's prompt template, read the run's input as JSON text in `input`, the item's title in
`title`, the item's key in `item_ref`, its repo in `repo`, and the attempt's id in `attempt_id`.
Every other placeholder of the prompt-template lib renders empty. A run on a try gets a line after
the template that keeps its pushes on the try's branches, and the try's id in `BOXXY_TRY`.

`forget` removes the attempt's worktree and plug-in folder and the record of its session. A start
sent again after a restart removes what the first start left, then adds the worktree again.

## The query

Each `query()` gets these options:

- `cwd` is the worktree, and `model` and `effort` come from the recipe's settings.
- `tools` is the recipe's `tools`. The worker always passes it, so the agent has no other tool. The
  SDK's default inventory is wide. `allowedTools` is the same list, so each listed tool runs without
  a prompt.
- `permissionMode` is the agent entry's, `dontAsk` by default, so a call that would still prompt is
  refused. Calls that need no approval, such as file reads and read-only shell commands, still run,
  so the host must keep each agent's process to its worktree and the mirrors.
- `plugins` holds the attempt's skills plug-in folder.
- `settingSources: []` and `strictMcpConfig: true`, so the agent loads no settings file, `.mcp.json`
  or `CLAUDE.md` from the repo or the user. Managed policy settings on the host still load, so keep
  them free of hooks that read the agent's environment. A repo's hooks and MCP servers would
  otherwise run commands outside the recipe's tools, with the agent's environment. When a prompt
  needs the repo's agent instructions, tell the agent in the prompt to read them.
- `env` is the agent entry's environment and nothing else. The SDK's `env` replaces the child's
  environment, so nothing of the server's reaches the agent.
- `outputFormat` is a JSON Schema format with the request's `outcomes` unchanged. `read` takes
  `structured_output.result`, and the SDK re-prompts on a value that misses the schema.
- `resume` names the session for an attempt that continues one, and `sessionId` names a fresh one.

The tools never include the built-in `AskUserQuestion`, so the agent never waits on a person
mid-run. A step that needs a person declares an outcome for it.

`read` reports no `touched`, because an agent's outcome names a pull request by repo and number,
never by GitHub's id. A start's `recorded` bag holds `repo`, `startCommit`, `sessionId` and the
session's `modelUsage` totals.

## Sessions and continues

A fresh attempt starts a new session with an id the worker picks, and writes a session record under
`root/sessions` with the session's worktree, repo, start commit and spend. An attempt whose run
continues another resumes that attempt's session in the worktree its record names, so the agent
finds the files the session left there, however long the chain of continues. When the worker has no
record or no worktree for the continued session, or the run's repo is not the session's, it starts a
fresh session and sets `fresh: 'true'` in `recorded`.

## Usage

A resumed session's result counts every query of the session, so the worker reports the result's
totals less the totals in the session record, which it rewrites at each result. The record keeps no
totals from an aborted query, so an aborted query's tokens count on the next attempt that continues
its session. The usage counts come from the result's `modelUsage`, which includes subagents, never
from its `usage`, which leaves them out. The cost is the result's `total_cost_usd` with the basis
`list-price`, since Claude Code prices tokens from its own table. A query still running reads
`going` with its usage `unavailable`.

A crashed query can end with a result whose totals are zeroed. When a result reports less than the
session record for any model or for the cost, the attempt's usage reads `unavailable`, and the
worker keeps the record as it was, so the next attempt of the session subtracts the right totals.

A `success` result with `is_error: true` fails the attempt as an agent error, unless its message
says the account hit its usage limit. That result reads `usage-limit`, so dispatch returns the
attempt instead of failing it. The worker matches the message against the SDK's own list of
usage-limit prefixes, so an SDK upgrade brings each new wording with it.
