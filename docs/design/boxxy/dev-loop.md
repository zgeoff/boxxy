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

Each command is one procedure. The CLI is generated from the contract with `@zgeoff/orpc-cli`: one
command per procedure, flags from the input schema, one line of JSON on stdout, and shared exit
codes.

| Command                     | Runs      | Does                                                                   |
| --------------------------- | --------- | ---------------------------------------------------------------------- |
| `boxxy build`               | locally   | builds the working tree, and prints the version hash                   |
| `boxxy check`               | locally   | the same build, then every fault `checkDeployment` finds               |
| `boxxy history pull <item>` | on server | writes an item's history as a fixture file                             |
| `boxxy plan`                | on server | returns what the working tree's flows would change for existing items  |
| `boxxy draft put`           | on server | sends the working tree's files, which the server builds into a draft   |
| `boxxy try`                 | on server | files a try item on a draft, and compares its runs with the past ones  |
| `boxxy why <item>`          | on server | says why the item is where it is                                       |
| `boxxy challenger put`      | on server | pins a merged commit as a challenger for a share of one kind's filings |

`boxxy try --draft d_7c1e --from item-412 --at build/1` prints:

```jsonl
{"kind":"filed","try":"t_91c2","item":"try/t_91c2","draft":"d_7c1e","from":"item-412","at":"build/1"}
{"kind":"settled","key":"build/1","outcome":"built","usage":{"input":412000,"output":18300},"minutes":41}
{"kind":"compared","key":"build/1","past":{"outcome":"built","usage":{"input":655000,"output":24100},"minutes":63},"valueDiff":["pullRequest.head"]}
```

### Errors

A refusal is a declared error, never an output. It goes to stderr as `{ "error": { … } }`:

```ts
// @boxxy/contract
interface DeclaredError {
  readonly code: string; // stable; a caller may branch on it
  readonly message: string; // one sentence
  readonly next: string; // a command the caller can run as it is written
  readonly family: 'refused' | 'usage' | 'unavailable' | 'bug'; // picks the exit code
  readonly file?: string; // set when the error points at a line of the deployment
  readonly line?: number;
}
```

### The build

One build function turns a deployment's files into a bundle and its version hash.
[The engine](./engine.md) defines the function, the hash and the port to the bundler. `boxxy build`
and `boxxy check` run it on the working tree, CI runs it on a pull request, and the server runs it
on each live commit and on the files of each draft. No caller sends the server a bundle or a hash.

### Tests

The testing package runs the real declarations through the engine's own `evaluate`, with no server
and no stand-in for the kit.

```ts
// the deployment repo
import { buildHistory, evaluate, loadHistory } from '@boxxy/testing';

test('a review that asks for changes sends its findings to a second build', async () => {
  const history = buildHistory(bug)
    .done('build', 'build/1', 'built', built) // a value that fits the step's `built` schema
    .done('review', 'review/1', 'changes-requested', { head, findings })
    .done('verify', 'verify/1', 'verified', { head });

  const evaluation = await evaluate({ kind: bug, item: bugItem, history });

  expect(evaluation.intents).toMatchObject([{ kind: 'start', step: 'build', key: 'build/2', input: { findings } }]);
});

test('the changed flow still merges a real item', async () => {
  const { item, history } = await loadHistory(bug, 'fixtures/item-412.json'); // from `boxxy history pull`

  expect((await evaluate({ kind: bug, item, history })).verdict).toStrictEqual({ kind: 'end', reason: 'merged' });
});
```

```ts
// @boxxy/testing. It imports libs only: the kit and the engine.
// A handle name is a key of the kind's flow's `steps`, as in the kind's `recipes`.
interface HistoryBuilder<K extends AnyKind> {
  // a settled attempt; the value must fit the schema of the named outcome of that step
  done<H extends HandleOf<K>, O extends OutcomeOf<K, H>>(handle: H, key: string, outcome: O, value: ValueOf<K, H, O>): HistoryBuilder<K>;
  failed(handle: HandleOf<K>, key: string, how?: 'failed' | 'lost' | 'timed-out'): HistoryBuilder<K>;
  cancelled(handle: HandleOf<K>, key: string): HistoryBuilder<K>;

  // an attempt going now under the key, so the flow's handle reports `going`
  going(handle: HandleOf<K>, key: string): HistoryBuilder<K>;

  // an item this one filed has ended
  filedItemEnded(key: string, reason: string): HistoryBuilder<K>;

  // what a person did: reopened a key, or closed the item
  retry(key: string): HistoryBuilder<K>;
  close(reason: string): HistoryBuilder<K>;
}

declare function buildHistory<K extends AnyKind>(kind: K): HistoryBuilder<K>;
declare function loadHistory<K extends AnyKind>(kind: K, path: string): Promise<{ item: Item<z.ZodObject>; history: HistoryBuilder<K> }>;

// The engine's `evaluate`, with a kind in place of the flow and its recipes, and a builder in
// place of the history and the going keys. It returns what the engine's returns, unchanged.
declare function evaluate<K extends AnyKind>(input: { kind: K; item: Item<z.ZodObject>; history: HistoryBuilder<K> }): Promise<Evaluation>;
```

`Evaluation` and `evaluate` belong to [the engine](./engine.md). The builder gives each entry the
recipe the kind binds to its handle, counts each key's attempts from 1, and numbers the entries in
the order of the calls.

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

const fresh = await client.try.file({ draft: 'd_7c1e', kind: 'bug', title: 'Retry the upload', fields });
const copy = await client.try.file({ draft: 'd_7c1e', from: 'item-412', at: 'build/1' });
// → { try: 't_91c2', item: 'try/t_91c2' }
//   or error { code: 'try_key_not_wanted', message: 'The draft's flow does not ask for build/1 after the copied history.', next: 'boxxy plan' }
//   or error { code: 'try_needs_scratch_pull_request', message: 'merge/1 writes to a live pull request.', next: 'boxxy try --draft d_7c1e --from item-412 --at build/1' }
```

```ts
// @boxxy/contract
type TryFiling =
  // an item of a kind, filed on the draft; it runs from its first step to its end in the try target
  | { readonly draft: string; readonly kind: string; readonly title: string; readonly body?: string; readonly fields: Readonly<Record<string, unknown>> }
  // A copy of a past item. The copy holds the past item's history before the first attempt under
  // `at`, so the draft's flow asks for that run first.
  | { readonly draft: string; readonly from: string; readonly at: string };

interface TryFiled {
  readonly try: string; // unique per try, so one draft can try one item twice
  readonly item: string; // the try item's key, which holds the try's id
}
```

A try target is where a worker writes for an item on a draft, in place of the real thing. The
server's configuration gives a writing worker its try target. A deployment and a draft cannot set
one. [Dispatch](./dispatch.md) applies the rule before each start, and
[the software plug-in](./software.md) says what the try target of software work is.

A challenger is a pinned version with no expiry, for comparing two versions on real work.
`challenger.put` takes `{ commit, kind, share }`, and `challenger.remove` takes `{ kind }`.

### Why

```ts
const why = await client.item.why({ item: 'item-388' });
// → {
//     version: 'b3a9…', flow: 'build', trigger: 91822,
//     reads: ['design', 'build/1', 'review/1', 'verify/1'],
//     verdict: { kind: 'waiting' },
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

  readonly wanted: readonly {
    readonly key: string;
    readonly state: 'wanted' | 'going' | 'asked' | 'asleep' | 'used-up';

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
- Every command prints one line of JSON on stdout, or JSON lines for a command that streams. An
  error goes to stderr in the declared shape.
- The CLI never prompts. A command that needs a choice fails, with the choices in `next`.
- Every declared error has a `code`, a `message` and a `next`. A test walks the contract and
  fails on a declared error with no default `next`.
- A procedure that an agent calls from inside a session changes only by addition. An agent image
  pins a CLI binary, and a server deploy can run ahead of it.

**Build and check**

- The CLI, CI and the server run the same build function, and the same files give the same hash.
- The server builds every version it loads from files. It takes no bundle and no hash from a
  caller.
- `boxxy check` returns every fault of the build and of `checkDeployment` at once, checked against
  the live version's step contracts.

**Tests**

- `@boxxy/testing` imports the kit and the engine, and no module, adapter or app.
- `history pull` writes the item and its history entries with their values, and `loadHistory`
  reads that file back to the same entries.

**Plan**

- The plan evaluates every open item, and a sample of ended items of the size asked for.
- The server builds, loads and evaluates a plan's and a draft's code in an evaluator process with
  no network access, as [the engine](./engine.md) defines, and never in its own process.
- The plan writes nothing to the store, and loads no version for an item to run on.
- A plan over 20,000 open items returns in under 60 seconds.
- A draft or a plan never changes a limit or a pool. Both read the live version's policy.

**Drafts**

- A draft is write-once: a second put of a changed tree makes a second draft.
- A draft belongs to the caller who put it, and expires 24 hours after the put.
- The server refuses a draft that fails the build or `checkDeployment`.
- A draft loads as a version beside the live one. No item moves to it, and no source files on it.
- The server holds at most 20 loaded drafts. A put past that is refused, with the command that
  lists the caller's drafts in `next`.

**Tries**

- A try item's version is its draft, pinned at filing and never changed.
- A try item never becomes real work. No command moves it to the live version.
- A try item has `try: true` on every fact about it, takes real seats, and counts in real limits.
- An item that a try item's flow files is a try item on the same draft.
- When a draft expires, each open try item on it holds with the reason `draft expired`, and each
  of its runs still going is cancelled.
- Each `try.file` makes a new try id and a new item, whatever the draft and the past item.
- A copy holds the past item's history before the first attempt under `at`, and nothing after it.
- Before it files a copy, the server evaluates the draft's flow over the copied history. When the
  evaluation starts no run under `at`, the server refuses with `try_key_not_wanted` and files
  nothing.
- When the run under `at`, or a run that evaluation starts beside it, has an input that names a
  pull request outside the try target, the server refuses with `try_needs_scratch_pull_request` and
  files nothing, whatever the worker's effects. A copy at a sign-off is refused the same way.
- Each run that evaluation starts gets, through the worker's start, the image digest and the start
  commit that the past item's attempt under `at` recorded.
- The comparison of a try gives, for each run under a key the past item ran too: both outcomes,
  the paths where the two values differ, both usages and both run times. A usage that the record
  holds as unavailable is given as unavailable.

**Why**

- `why` reads the stored evaluation, the state of each wanted run's attempt, and the claim's
  stored decision. It evaluates nothing.

**Challengers and rollback**

- A challenger is built from a commit on the deployment repo's main branch, and has no expiry.
  One kind has at most one challenger.
- An item of a kind with a challenger is filed pinned to the challenger with the chance `share`,
  decided from the item's key, so a second filing under the key picks the same version.
- An item pinned to a challenger is real work. Removing the challenger stops new filings on it and
  nothing else: the item stays on that version until it ends, and the server keeps the bundle.
- A revert of the deployment's commit is the rollback. Every item on the live version follows the
  reverted commit at its next evaluation, and no item pinned to a draft or a challenger moves.

## Decisions

- **The loop is in the first version.** A draft, a plan and a try matter more than a second agent
  harness.
- **An item records which version it runs on, set once at filing.** Most items follow the live
  version. That one field gives tries and the assignment of experiments, and it does no more.
- **An item on a draft is a throwaway copy.** It never becomes real work.
- **boxxy gives no verdict on an experiment.** The record holds the data, and judging it belongs
  to whoever reads the record.
- **The CLI is generated from the contract,** and a refusal is a declared error with a next command.

## Designer's calls and assumptions

- **The server builds every bundle from files.** A hash the server computed itself names what it
  runs. The option turned down is to take a built bundle from the CLI, which would let a caller
  send code under another tree's hash.
- **The try target is the server's configuration.** A draft is unreviewed code, so the rule that
  keeps a try away from real repos sits where a draft cannot change it. The option turned down is
  a setting in the deployment.
- **A try redirects a write and never holds it.** An agent that builds must push to have been
  tried, so its push goes to a target that reaches nothing real. The option turned down is to
  hold each write and answer it from a fixture.
- **A rerun starts from a record of the past run.** A step's start is a fresh workspace from one
  image at one commit, so the image digest, the start commit and the input are enough to start a
  second run from the same place. The option turned down is a disk checkpoint at every run.
- **A copy cannot start at a step that writes to a live pull request.** A review post, a sign-off
  and a merge each name the pull request of the past build. A try of one of them is a fresh try
  item, or a copy from the build's key, which makes a pull request in the try target.
- **A challenger is a command, with its share stored on the server.** The deployment then needs no
  field that names another version of itself.
- **`why` reads facts stored when the decision was made.** An explanation derived later, from a
  reason string, can name the wrong cause.
- **Assumes `@zgeoff/orpc-cli` can run a procedure locally in place of a call to the server.** Its
  readme shows hand-written extra commands. Before building, the builder checks whether a
  local-only procedure can be generated. When it cannot, the builder writes those commands as
  extras that call the same functions, and says so in the pull request.
- **Assumes a kept session's uncommitted work is not needed to rerun a step.** A run that
  continues an earlier session starts, in a try, from that session's end commit. Before building
  the copy form, the builder checks that each software step pushes its work before it settles.
  When one does not, a try from that key is refused with a declared error.

## Accepted risks

- **A try spends real usage and holds a real seat.** It reaches the owner, who sees try items in
  the queue and in the record, and stops one with a cancel.
- **A try of a step that reads live data sees today's data.** The past run saw the data of its own
  day. It reaches whoever reads the comparison, which shows both inputs.
- **Two tries that push to one scratch repo can collide on a branch name.** It reaches the agent
  running the try, whose push fails, and a second try puts it right.

## Builder decides

- The names of internal functions and files, and the wording of each message.
- The fixture file's format, provided `loadHistory` reads what `history pull` writes.

## Out of scope

- A verdict, a score or a promotion gate for an experiment.
- The explorer, which feeds a flow every outcome of its runs. The first version exercises a flow
  through fixtures, the plan and tries. [The engine](./engine.md) holds the explorer's contract.

## Open questions

- **For the owner: the try target for software work.** A scratch repo, a token scoped to that
  repo, and an agent entry on the worker host all live outside boxxy, and the owner sets them up
  and names them in the server's configuration. [The software plug-in](./software.md) says what
  each must be. Until they exist, a try of a step that writes fails its attempt, and a try of a
  step that only reads runs.
- **For the owner: a token minted per try.** It waits on per-session GitHub App tokens at the
  credential broker. Until then the try target uses one long-lived token scoped to its repo.
