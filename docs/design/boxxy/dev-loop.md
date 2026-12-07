# Developing a deployment

An agent or the owner changes a flow, a recipe or a prompt in the deployment repo, and proves the
change on real work before it merges. Each step of that loop is one command: build, check, test
against real histories, see which open items the change would move, and try it on one item beside
the live version. Every command is a procedure in boxxy's API contract, so the CLI and the MCP
tools are the same operations with the same errors.

## Shape

```mermaid
flowchart LR
  tree[working tree] -->|"build, check"| bundle
  history[pulled histories] --> test[local tests]
  bundle --> test
  bundle -->|"plan"| diff[what would change]
  bundle -->|"draft put"| draft[draft on the server]
  draft -->|"try"| item[try item]
  item --> compare[comparison with the past run]
  tree -->|"pull request"| live[live version]
```

## Contracts

### Commands

Each command is one procedure. The CLI is generated from the contract with `@zgeoff/orpc-cli`: one
command per procedure, flags from the input schema, one line of JSON on stdout, and shared exit
codes.

| Command                     | Runs      | Does                                                                  |
| --------------------------- | --------- | --------------------------------------------------------------------- |
| `boxxy build`               | locally   | builds the working tree into a bundle, and prints its content hash    |
| `boxxy check`               | locally   | builds, then returns every fault `checkDeployment` finds              |
| `boxxy history pull <item>` | on server | writes an item's history as a fixture file                            |
| `boxxy plan`                | on server | returns what the working tree's flows would change for existing items |
| `boxxy draft put`           | on server | uploads the built working tree as a draft                             |
| `boxxy try`                 | on server | files a try item on a draft, and compares its runs with the past ones |
| `boxxy why <item>`          | on server | says why the item is where it is                                      |

```sh
boxxy try --draft d_7c1e --copy-of item-412 --from build/1
```

```jsonl
{"kind":"filed","item":"try/item-412/d_7c1e","draft":"d_7c1e","copyOf":"item-412","from":"build/1"}
{"kind":"settled","key":"build/1","outcome":"built","tokens":{"input":412000,"output":18300},"minutes":41}
{"kind":"compared","key":"build/1","past":{"outcome":"built","tokens":{"input":655000,"output":24100},"minutes":63},"valueDiff":["pullRequest.head"]}
```

### Errors

A refusal is a declared error, never an output. Each declared error has one shape:

```json
{
  "error": {
    "code": "draft_expired",
    "message": "Draft d_7c1e expired 3 hours ago.",
    "next": "boxxy draft put",
    "family": "refused"
  }
}
```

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

```ts
const built = await buildDeployment(sources);
// → { ok: true, value: { hash: 'b3a9…', bundle: '…one ES module…', contracts: { … } } }
//   or { ok: false, failure: [{ kind: 'import-outside-kit', file: 'flows/build.ts', line: 3, name: 'node:fs' }] }
```

```ts
// @boxxy/kit/build. One function, called by the CLI, by CI and by the server.
declare function buildDeployment(sources: DeploymentSources): Promise<Result<BuiltDeployment, readonly BuildFault[]>>;

// Adapters: a working tree, a git commit, and an in-memory map in @boxxy/testing.
interface DeploymentSources {
  readonly commit: string | null; // null for a working tree with uncommitted changes
  read(path: string): Promise<Uint8Array | null>;
  list(): Promise<readonly string[]>;
}

interface BuiltDeployment {
  readonly hash: string; // over the bundle and every file a recipe's settings name
  readonly bundle: string;
  readonly contracts: StepContracts; // each step's schemas, for the add-only check
}
```

### Tests

The testing package runs the real declarations, with no server and no stand-in for the kit.

```ts
// the deployment repo
import { buildHistory, evaluate, loadHistory } from '@boxxy/testing';

test('a review that asks for changes sends its findings to a second build', async () => {
  const history = buildHistory()
    .done(build, 'build/1', 'built', { pullRequest })
    .done(review, 'review/1', 'changes-requested', { findings })
    .done(verify, 'verify/1', 'passed', {});

  const evaluation = await evaluate(buildFlow, bugItem, history);

  expect(evaluation.wanted).toMatchObject([{ step: 'build', key: 'build/2', input: { findings } }]);
});

test('the changed flow still merges a real item', async () => {
  const { item, history } = await loadHistory('fixtures/item-412.json'); // from `boxxy history pull`

  expect((await evaluate(buildFlow, item, history)).verdict).toStrictEqual({ kind: 'end', reason: 'merged' });
});
```

```ts
// @boxxy/testing
interface HistoryBuilder {
  // the value must fit the schema of the named outcome of that step
  done<S extends AnyStep, O extends keyof S['outcomes']>(step: S, key: string, outcome: O, value: z.input<S['outcomes'][O]>): HistoryBuilder;
  failed(step: AnyStep, key: string, cause?: 'failed' | 'lost' | 'timed-out'): HistoryBuilder;
  cancelled(step: AnyStep, key: string): HistoryBuilder;
  lever(lever: string, key?: string): HistoryBuilder;
}

declare function buildHistory(): HistoryBuilder;
declare function loadHistory(path: string): Promise<{ item: Item<z.ZodObject>; history: HistoryBuilder }>;
declare function evaluate(flow: AnyFlow, item: Item<z.ZodObject>, history: HistoryBuilder): Promise<Evaluation>; // the engine's own function
declare function explore(flow: AnyFlow, options: ExploreOptions): Promise<Exploration>;

// runs a whole deployment in memory: the real engine and claim, a store in memory, and a worker
// that answers each run from a script
declare function createTestServer(options: { deployment: Deployment; worker: ScriptedWorker }): TestServer;
```

`Evaluation`, `ExploreOptions` and `Exploration` belong to [the engine](./engine.md).

### The plan

```ts
const plan = await client.deployment.plan({ bundle, hash, sample: 200 });
// → {
//     evaluated: { open: 3104, ended: 200 },
//     changed: [{ item: 'item-388', wanted: { before: ['review/2'], after: ['review/2', 'verify/2'] } }],
//     verdicts: [{ item: 'item-120', before: { kind: 'hold', reason: 'blocked' }, after: { kind: 'end', reason: 'declined' } }],
//     unread: [{ item: 'item-391', key: 'lint/1' }],
//     inputs: [{ item: 'item-402', key: 'build/2', paths: ['testPlan'] }],
//     faults: []
//   }
```

```ts
// @boxxy/contract
interface Plan {
  readonly evaluated: { readonly open: number; readonly ended: number };

  // items whose wanted runs differ under the working tree's flows
  readonly changed: readonly { item: string; wanted: { before: readonly string[]; after: readonly string[] } }[];

  // items whose hold or end differs
  readonly verdicts: readonly { item: string; before: Verdict | null; after: Verdict | null }[];

  // runs going now that the changed flow never starts; they run to their end and nothing reads them
  readonly unread: readonly { item: string; key: string }[];

  // runs not yet claimed whose input would differ, with the paths that differ
  readonly inputs: readonly { item: string; key: string; paths: readonly string[] }[];

  // evaluations that threw or passed the time limit
  readonly faults: readonly { item: string; fault: FlowFault }[];
}
```

### Drafts and tries

```ts
const draft = await client.draft.put({ bundle, hash, baseCommit });
// → { draft: 'd_7c1e', version: 'b3a9…', expiresAt: '2026-03-03T10:15:00Z' }

const fresh = await client.try.file({ draft: 'd_7c1e', kind: 'bug', title: 'Retry the upload', fields });
const copy = await client.try.file({ draft: 'd_7c1e', copyOf: 'item-412', from: 'build/1' });
// → { item: 'try/item-412/d_7c1e' }
//   or error { code: 'draft_expired', message: 'Draft d_7c1e expired 3 hours ago.', next: 'boxxy draft put' }
```

```ts
// @boxxy/contract
type TryFiling =
  // an item of a kind, filed on the draft
  | { readonly draft: string; readonly kind: string; readonly title: string; readonly body?: string; readonly fields: Readonly<Record<string, unknown>> }
  // A copy of a past item. The copy holds the past item's history before the run under `from`, so
  // the draft's flow asks for that run first.
  | { readonly draft: string; readonly copyOf: string; readonly from: string };
```

A try target is where a worker writes for an item on a draft, in place of the real thing. A
deployment binds a worker to a try target by naming the worker. The plug-in that owns the worker
defines what its try target is, and the worker applies it:

```ts
// @boxxy/kit, on the deployment
interface TryWorkers {
  // the names of the workers with `effects: 'write'` that have a try target in this deployment
  readonly tryWorkers?: readonly string[];
}
```

[The kit](./kit.md) defines a worker's `effects`, and [dispatch](./dispatch.md) applies the rule
before each start.

### Why

```ts
const why = await client.item.why({ item: 'item-388' });
// → {
//     version: 'b3a9…', flow: 'build', evaluatedAt: 91822,
//     read: ['design', 'build/1', 'review/1', 'verify/1'],
//     verdict: null,
//     wanted: [{ key: 'verify/1', state: 'waiting', pool: 'rest', ahead: 4, limits: [{ name: 'agent-sessions', max: 7, held: 7 }] }]
//   }
```

```ts
// @boxxy/contract
interface Why {
  readonly version: string;
  readonly flow: string;
  readonly evaluatedAt: number; // the record's sequence at the stored evaluation
  readonly read: readonly string[]; // the keys that evaluation read
  readonly verdict: Verdict | null;

  readonly wanted: readonly {
    readonly key: string;
    readonly state: 'waiting' | 'going' | 'asked' | 'used-up';

    // for a run that waits: its pool, the runs ahead of it, and each full limit it counts in
    readonly pool: string | null;
    readonly ahead: number | null;
    readonly limits: readonly { name: string; max: number; held: number }[];
  }[];
}
```

## Constraints

**Commands and errors**

- Every command is one procedure in the contract. A command that reads the working tree carries a
  local-only mark, and the server refuses a call to it.
- The MCP tools come from the same contract, with the same inputs, outputs and errors.
- Every command prints one line of JSON on stdout, or JSON lines for a command that streams. An
  error goes to stderr in the declared shape.
- The CLI never prompts. A command that needs a choice fails, with the choices in `next`.
- Every declared error has a `code`, a `message` and a `next`. A test walks the contract and
  fails on a declared error with no default `next`.
- A procedure that an agent calls from inside a session changes only by addition. An agent image
  pins a CLI binary, and a server deploy can run ahead of it.

**Build and check**

- `buildDeployment` is pure over its `DeploymentSources`. The CLI, CI and the server call the same
  function, and the same sources give the same `hash`.
- The build refuses an import of anything but the kit, the plug-ins the server ships, zod and the
  deployment's own files.
- `boxxy check` returns every fault of the build and of `checkDeployment` at once, checked against
  the live version's step contracts.

**Plan**

- The plan evaluates every open item, and a sample of ended items of the size asked for.
- The plan writes nothing to the store.
- A plan over 20,000 open items returns in under 10 seconds.
- A draft or a plan never changes a limit or a pool. Both read the live version's policy.

**Drafts**

- A draft is write-once: a second put of a changed tree makes a second draft.
- A draft belongs to the caller who put it, and expires 24 hours after the put.
- The server refuses a draft that fails the build or `checkDeployment`.
- A draft loads as a version beside the live one. No item moves to it, and no source files on it.
- The server holds at most 20 loaded drafts. A put past that is refused, with the command that
  lists the caller's drafts in `next`.

**Tries**

- A try item's version is its draft, set at filing and never changed.
- A try item never becomes real work. No command moves it to the live version.
- A try item has `try: true` on every fact about it, takes real seats, and counts in real limits.
- An item that a try item's flow files is a try item on the same draft.
- When a draft expires, each open try item on it holds with the reason `draft expired`, and each
  of its runs still going is cancelled.
- A copy holds the past item's history before the run under `from`, and nothing after it.
- A copy's first attempt under `from` gets the image digest and the start commit that the past
  attempt recorded.
- On a try item, a worker with `effects: 'write'` starts only when the draft names it in
  `tryWorkers`. A worker named there writes to its try target and nowhere else.
- `checkDeployment` refuses a deployment that names a worker in `tryWorkers` when the worker's
  plug-in has no try target in the deployment's settings.
- A job the server runs itself, such as a merge, follows the same rule as any writing worker.
- The comparison of a try gives, for each run under a key the past item ran too: both outcomes,
  the paths where the two values differ, both token counts and both run times.

**Why**

- `why` reads the stored evaluation and the claim's stored decision. It evaluates nothing.
- For a run that waits, `why` names each limit that is full and the count of runs ahead in its
  pool.

**Experiments and rollback**

- A deployment may name a challenger version for a kind, with a share. An item of that kind is
  filed on the challenger with that chance, decided from the item's key, so a second filing under
  the key picks the same version.
- A revert of the deployment's commit is the rollback. Every item on the live version follows the
  reverted commit at its next evaluation.

## Decisions

- **The loop is in the first version.** A draft, a plan and a try matter more than a second agent
  harness.
- **An item records which version it runs on, set once at filing.** Most items follow the live
  version. That one field gives tries and the assignment of experiments, and it does no more.
- **An item on a draft is a throwaway copy.** It never becomes real work.
- **boxxy gives no verdict on an experiment.** The record holds the data, and judging it belongs
  to whoever reads the record.
- **Rollback is a revert.** No command moves items between versions.
- **The CLI is generated from the contract,** and a refusal is a declared error with a next command.
- **The server builds each bundle itself and runs it in its own process.**

## Designer's calls and assumptions

- **A try redirects a write and never holds it.** An agent that builds must push to have been
  tried, so its push goes to a target that reaches nothing real. The option turned down is to
  hold each write and answer it from a fixture.
- **A rerun starts from a record, not a snapshot.** A step's start is a fresh workspace from one
  image at one commit, so the image digest, the start commit and the input are enough to start a
  second run from the same place. The option turned down is a disk checkpoint at every run.
- **The boundary of a try is the worker, not the flow.** A draft's flow is unreviewed code, so the
  rule that keeps a try away from real repos sits where a draft cannot change it.
- **`why` reads facts stored when the decision was made.** An explanation derived later, from a
  reason string, can name the wrong cause.
- **Working-tree commands are in the contract with a local-only mark.** Written by hand beside the
  contract, they would exist once for the CLI and again for MCP.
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
- **A try of a step that reads live data sees today's data, not the past run's.** It reaches
  whoever reads the comparison, which shows both inputs.
- **Two tries that push to one scratch repo can collide on a branch name.** It reaches the agent
  running the try, whose push fails, and a second try puts it right.

## Builder decides

- The names of internal functions and files, and the wording of each message.
- The fixture file's format, provided `loadHistory` reads what `history pull` writes.
- How the plan picks its sample of ended items.
- How the server caches a built bundle.
- The layout of the plan as a pull request comment.

## Out of scope

- A verdict, a score or a promotion gate for an experiment.
- A local copy of the whole server for a deployment's author. Tests run in memory, and a try runs
  on the real server.
- Recorded model calls for a test. A test of a flow needs no model, and a try calls the real one.

## Open questions

- **For the owner: the try target for software work.** A scratch repo, a token scoped to that
  repo, and an agent entry on the worker host all live outside boxxy, and the owner sets them up.
  [The software plug-in](./software.md) says what each must be. Until they exist, a try of a step
  that writes holds its item, and a try of a step that only reads runs.
- **For the owner: a token minted per try.** It waits on per-session GitHub App tokens at the
  credential broker. Until then the try target uses one long-lived token scoped to the scratch
  repo.
