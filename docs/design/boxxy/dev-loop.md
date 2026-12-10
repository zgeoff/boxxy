# Developing a deployment

An agent or the owner changes a flow, a recipe or a prompt in the deployment repo, and proves the
change on real work before it merges. Each step of that loop is one command: build, check, test
against real histories, see which open items the change would move, and try it on one item beside
the live version. Every command is a procedure in boxxy's API contract, so the CLI and the MCP
tools are the same operations with the same errors.

## Shape

```mermaid
flowchart LR
  tree[working tree] -->|"build, check"| faults[faults, or a hash]
  history[pulled histories] --> test[local tests]
  tree --> test
  tree -->|"plan"| diff[what would change]
  tree -->|"draft put"| draft[draft on the server]
  draft -->|"try"| item[try item]
  item --> compare[comparison with the past run]
  tree -->|"pull request"| live[live version]
```

## Contracts

### Commands

Each command is one procedure. `@zgeoff/orpc-cli` generates the CLI from the contract, with one
command per procedure, flags from the input schema, one line of JSON on stdout, and shared exit
codes. `--human` prints the same result for a person to read. The repo commits the generated
command tree as `cli.json`, so a pull request that changes a command shows the change in its diff.
The table lists the commands of the loop; [reports and messages](./messages.md) adds
`boxxy item file` and `boxxy item send`.

| Command                     | Runs      | Does                                                                   |
| --------------------------- | --------- | ---------------------------------------------------------------------- |
| `boxxy build`               | locally   | builds the working tree, and prints the build's hash                   |
| `boxxy check`               | locally   | the same build, then every fault `checkDeployment` finds               |
| `boxxy history pull <item>` | on server | prints an item's history as a fixture, to redirect into a file         |
| `boxxy plan`                | on server | returns what the working tree's flows would change for existing items  |
| `boxxy draft put`           | on server | sends the working tree's files, which the server builds into a draft   |
| `boxxy draft list`          | on server | lists the caller's own drafts that have not expired                    |
| `boxxy try`                 | on server | files a try item on a draft, and compares its runs with the past ones  |
| `boxxy why <item>`          | on server | says why the item is where it is                                       |

The contract has one procedure for each command of the loop, and one for each other call a person
or an agent makes. [The API contract](../../architecture/contract.md) describes the built contract.
Its procedures, by name, are these:

- the loop: `build` and `check`, which are local-only, `history.pull`, `deployment.plan`,
  `draft.put`, `draft.list`, `try.file` and `item.why`;
- the items: `item.file`, `item.send`, `item.get`, `item.list`, `item.edit` and `item.close`;
- the runs: `run.retry` and `run.cancel`;
- the versions: `versions.put`.

`boxxy try --draft d_7c1e --from item-412 --at build/1` prints:

```jsonl
{"kind":"filed","try":"t_91c2","item":"try/t_91c2","draft":"d_7c1e","from":"item-412","at":"build/1"}
{"kind":"settled","key":"build/1","outcome":"built","usage":{"input":412000,"output":18300},"minutes":41}
{"kind":"compared","key":"build/1","past":{"outcome":"built","usage":{"input":655000,"output":24100},"minutes":63},"valueDiff":["pullRequest.head"]}
```

### Errors

A refusal is a declared error, never an output. Read [the CLI](../../architecture/cli.md#errors)
for the error's shape on stderr and the exit code each family picks.

### The build

One build function turns a deployment's files into a bundle and the bundle's hash.
[Versions](./versions.md) defines the function, the hash and the port to the bundler. `boxxy build`
and `boxxy check` run it on the working tree, CI runs it on a pull request, and the server runs it
on each live commit and on the files of each draft. No caller sends the server a bundle or a hash.

### Tests

A deployment's own tests drive its flows through the engine with history fixtures. Read
[flow tests](../../architecture/flow-tests.md) for how.

### The plan

```ts
const plan = await client.deployment.plan({ files, sample: 200 });
// → {
//     version: 'b3a9…',
//     evaluated: { open: 3104, ended: 200 },
//     changed: [{ item: 'item-388', wanted: { before: ['review/2'], after: ['review/2', 'verify/2'] } }],
//     verdicts: [{ item: 'item-120', before: { kind: 'hold', reason: 'blocked', key: null }, after: { kind: 'end', reason: 'declined' } }],
//     unread: [{ item: 'item-391', key: 'lint/1' }],
//     inputs: [{ item: 'item-402', key: 'build/2', paths: ['testPlan'] }],
//     faults: []
//   }
```

```ts
// @boxxy/contract. `EvaluationVerdict` and `FlowFault` belong to the engine.
interface PlanInput {
  readonly files: Readonly<Record<string, string>>; // the deployment's files: path to text
  readonly sample: number; // how many ended items to evaluate beside every open one
}

interface Plan {
  readonly version: string; // the hash the server built from the files
  readonly evaluated: { readonly open: number; readonly ended: number };

  // items whose wanted runs differ under the working tree's flows
  readonly changed: readonly { item: string; wanted: { before: readonly string[]; after: readonly string[] } }[];

  // items whose verdict differs
  readonly verdicts: readonly { item: string; before: EvaluationVerdict; after: EvaluationVerdict }[];

  // runs going now, or results kept, under a key the changed flow never reads
  readonly unread: readonly { item: string; key: string }[];

  // runs not yet claimed whose input would differ, with the paths that differ
  readonly inputs: readonly { item: string; key: string; paths: readonly string[] }[];

  // evaluations that threw or passed the time limit
  readonly faults: readonly { item: string; fault: FlowFault }[];
}
```

### Drafts and tries

```ts
const draft = await client.draft.put({ files, baseCommit });
// → { draft: 'd_7c1e', version: 'b3a9…', expiresAt: '2026-03-03T10:15:00Z' }
//   or error { code: 'draft_refused', message: 'The draft has 2 faults.', next: 'boxxy check' }

const fresh = await client.try.file({ draft: 'd_7c1e', type: 'bug', title: 'Retry the upload', fields });
const copy = await client.try.file({ draft: 'd_7c1e', from: 'item-412', at: 'build/1' });
// → { try: 't_91c2', item: 'try/t_91c2' }
//   or error { code: 'try_key_not_wanted', message: 'The draft's flow does not ask for build/1 after the copied history.', next: 'boxxy plan' }
```

```ts
// @boxxy/contract
type TryFiling =
  // an item of a type, filed on the draft; it runs from its first step to its end on try branches
  | { readonly draft: string; readonly type: string; readonly title: string; readonly body?: string; readonly fields: Readonly<Record<string, unknown>> }
  // A copy of a past item. The copy holds the past item's history before the first attempt under
  // `at`, so the draft's flow asks for that run first.
  | { readonly draft: string; readonly from: string; readonly at: string };

interface TryFiled {
  readonly try: string; // unique per try, so one draft can try one item twice
  readonly item: string; // the try item's key, which holds the try's id
}
```

A try writes to the real repo, on branches under `try/<try id>/`, and its pull requests are drafts
labelled `try` that never merge. [Dispatch](./dispatch.md) passes each attempt its try, and
[plug-ins](./plugins.md#the-try-boundary) says how GitHub's workers confine their writes to it and
clear them when the try ends.

### Why

```ts
const why = await client.item.why({ item: 'item-388' });
// → {
//     version: 'b3a9…', flow: 'build', trigger: 91822,
//     reads: ['design', 'build/1', 'review/1', 'verify/1'],
//     verdict: { kind: 'waiting' }, awaits: [],
//     wanted: [{ key: 'verify/1', state: 'wanted', pool: 'rest', ahead: 4, limits: [{ name: 'agent-sessions', max: 7, held: 7 }] }]
//   }
```

```ts
// @boxxy/contract. Each field is read from stored data, which Constraints lists.
interface Why {
  readonly version: string;
  readonly flow: string;
  readonly trigger: number; // the record's sequence of the fact that caused the stored evaluation
  readonly reads: readonly string[]; // the keys that evaluation read
  readonly verdict: EvaluationVerdict;
  readonly awaits: readonly string[]; // the messages the flow waits on

  readonly wanted: readonly {
    readonly key: string;
    readonly state: 'wanted' | 'going' | 'used-up';

    // for a run that waits: its pool, the runs ahead of it, and each full limit it counts in
    readonly pool: string | null;
    readonly ahead: number | null;
    readonly limits: readonly { name: string; max: number; held: number }[];
  }[];
}
```

## Constraints

**Commands and errors**

- Every command is one procedure in the contract. A command the table marks `locally` carries a
  local-only mark, and the server serves no procedure for it. `plan` and `draft put` read the
  working tree in the CLI, and send its files to a procedure on the server.
- The MCP tools come from the same contract, with the same inputs, outputs and errors.
- Every command prints one line of JSON on stdout, or JSON lines for a command that streams. A
  declared error goes to stderr in the declared shape.
- The CLI never prompts. A command that needs a choice fails, with the choices in `next`.
- Every declared error has a `code`, a `message` and a `next`. A test walks the contract and
  fails on a declared error with no default `next`.
- A procedure that an agent calls from inside a session changes only by addition. An agent image
  pins a CLI binary, and a server deploy can run ahead of it.

**Build and check**

- The CLI, CI and the server run the same build function, and the same files give the same hash.
- The server builds every version it loads from files. It takes no bundle and no hash from a
  caller.
- `boxxy check` returns every fault of the build and of `checkDeployment` at once. It skips the
  comparison with the live version's contracts and with the server install's installed names, and
  the server applies both at the put.

**Tests**

- `history pull` prints the item and its history entries with their values, and `loadHistory`
  reads that output, saved to a file, back to the same entries.

**Plan**

- The plan evaluates every open item, and a sample of ended items of the size asked for.
- The server builds, loads and evaluates a plan's and a draft's code in an evaluator process with
  no network access, as [versions](./versions.md) defines, and never in its own process.
- The plan writes nothing to the store, and loads no version for an item to run on.
- A plan over 20,000 open items returns in under 60 seconds.
- A draft or a plan never changes a limit or a pool. Both read the live version's policy.

**Drafts**

- A draft is write-once: a second put of a changed tree makes a second draft.
- A draft belongs to the caller who put it, and expires 24 hours after the put.
- The server refuses a draft that fails the build or `checkDeployment`.
- A draft loads as a version beside the live one. No item moves to it, and no source files on it.
- The server holds at most 20 loaded drafts. It refuses a put past that with `draft_limit_reached`,
  whose `next`, `boxxy draft list`, lists the caller's drafts.

**Tries**

- A try item's version is its draft, pinned at filing and never changed.
- A try item never becomes real work. No command moves it to the live version.
- A try item has `try: true` on every fact about it, takes real seats, and counts in real limits.
- An item that a try item's flow files is a try item on the same draft. A try item's filing keys
  are scoped to its try id, so a try's filing never binds to a live item or another try's.
- When a draft expires, each open try item on it holds with the reason `draft expired`, and each
  of its runs still going is cancelled.
- Each `try.file` makes a new try id and a new item, whatever the draft and the past item.
- A copy holds the past item's history up to the first claim under `at`, and nothing after it. An
  attempt's entry lands at its settle, so the store keeps each attempt's history sequence at its
  claim, and the copy cuts there.
- Before it files a copy, the server evaluates the draft's flow over the copied history. When the
  evaluation starts no run under `at`, the server refuses with `try_key_not_wanted` and files
  nothing.
- The run under `at` gets, through the worker's start, the bag the past item's attempt under `at`
  recorded, such as the agent worker's start commit. Every other run starts with no `rerun`.
- For each run under a key the past item ran too, the comparison of a try shows both outcomes,
  the paths where the two values differ, both usages and both run times. A usage that the record
  holds as unavailable is given as unavailable.

**Why**

- `why` reads the stored evaluation, the state of each wanted run's attempt, and the claim's
  stored decision. It evaluates nothing.

**Rollback**

- A revert of the deployment's commit is the rollback. Every item on the live version follows the
  reverted commit at its next evaluation, and no item pinned to a draft moves.

## Decisions

- **The loop is in the first version.** A draft, a plan and a try matter more than a second agent
  harness.
- **An item records which version it runs on, set once at filing.** Most items follow the live
  version, and a try uses that one field. A split of new items between two merged variants is a
  route, as [the kit](./kit.md#an-item-type-and-a-source) defines.
- **An item on a draft is a throwaway copy.** It never becomes real work.
- **Trying a change costs one draft put and one try.** Running many trials at once is not a goal of
  the first version, and nothing in the design blocks it.
- **boxxy gives no verdict on a trial.** The record holds the data, and whoever reads the record
  judges it.
- **The CLI is generated from the contract,** and a refusal is a declared error with a next command.

## Designer's calls and assumptions

- **The server builds every bundle from files.** A hash the server computed itself names what it
  runs. The option turned down is to take a built bundle from the CLI, which would let a caller
  send code under another tree's hash.
- **A try writes to the real repo and never lands.** An agent that builds must push for its work
  to count, so it pushes a try branch and opens a draft pull request, which the merge job refuses.
  Two options were turned down: a scratch copy of each repo, which costs a setup per repo and drifts
  from the real one, and stopping each write to answer it from a fixture.
- **A rerun starts from a record of the past run.** A step's start is a fresh workspace at one
  commit, so the worker's recorded bag and the input are enough to start a second run from the same
  place. The option turned down is a disk checkpoint at every run.
- **The core never checks what a try's input names.** A copy at a step that writes to a live pull
  request, such as a merge, reaches the write worker, which refuses every merge on a try: the merge
  job ends the run `blocked`.
- **`why` reads facts stored when the decision was made.** An explanation derived later, from a
  reason string, can name the wrong cause.
- **`@zgeoff/orpc-cli` can't run a procedure locally in place of a call to the server.** So
  [the CLI](../../architecture/cli.md#the-command-tree) hides the generated `build` and `check`
  commands, and writes its own that call the same functions.
- **Assumes a kept session's uncommitted work is not needed to rerun a step.** A run that
  continues an earlier session starts, in a try, from the head that run's outcome names. Before
  building the copy form, the builder checks that the example deployment's agent steps push their
  work before they settle.
  When one does not, a try from that key is refused with a declared error.

## Accepted risks

- **A try spends real usage and holds a real seat.** It reaches the owner, who sees try items in
  the queue and in the record, and stops one with a cancel.
- **A try of a step that reads live data sees today's data.** The past run saw the data of its own
  day. It reaches whoever reads the comparison, which shows both inputs.
- **`boxxy check` passes a deployment that the server's put refuses.** The local check has no live
  version and no server install, so it misses a narrowed outcome or `receives` schema, and a worker,
  function, process or reporter that the deployment's plug-ins declare and the server install
  lacks. It reaches the author at the draft put or the commit's put, which refuses with the fault.

## Builder decides

- The names of internal functions and files, and the wording of each message.
- The fixture file's format, provided `loadHistory` reads what `history pull` writes.

## Out of scope

- A verdict on a split between two flows. The record's `item.filed` facts name each item's flow,
  and a consumer judges the split from them.
- The explorer, which feeds a flow every outcome of its runs. The first version exercises a flow
  through fixtures, the plan and tries. The explorer's contract is in [the engine](./engine.md).

## Open questions

None.
