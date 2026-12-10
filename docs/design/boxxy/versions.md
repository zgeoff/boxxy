# Versions and the evaluator

- **Decision records:** [0003](../../decisions/0003-deployment-in-git-levers-as-facts.md)

The server builds each deployment commit, and each draft a caller puts, into one bundle, and stores
it as a version. Deployment code from a version runs only in the evaluator: a child process that
reads only its bundle, with no store, environment, credential, process or network. Each item
records the version it runs on when it is filed. [The engine](./engine.md) sends the evaluator the
items to evaluate.

The build, the put of a commit and the evaluator process are built: read
[versions and the evaluator](../../architecture/versions.md). Drafts, the version an item records,
and keeping a bundle across a restart are not built yet.

## Shape

```mermaid
flowchart LR
  commit[live commit] -->|"source files"| build[buildVersion]
  draft[draft put] -->|"source files"| build
  build -->|"bundle, hash"| check[checkDeployment in an evaluator]
  check -->|"stored"| version[(version)]
  version -->|"bundle"| evaluator[evaluator process]
  refresh[the engine's refresh loop] -->|"item, history, going keys"| evaluator
  evaluator -->|"evaluation"| refresh
```

## Contracts

```ts
const put = await versions.put({ commit: '4be1…', files });
// → { ok: true, value: { hash: 'b3c1…', manifest: { itemTypes: [ … ], limits: [ … ], pools: [ … ] } } }
//   or { ok: false, failure: [{ kind: 'unknown-worker', recipe: 'build-bug-v1', worker: 'agent-session' }] }

const evaluation = await evaluator.evaluate({ version: 'b3c1…', item, history, going });
const parsed = await evaluator.parse({ version: 'b3c1…', step: 'build', outcome: 'built', value });
// → { ok: true, value: { pullRequest: { … } } }   or { ok: false, failure: ['pullRequest: required'] }
```

```ts
// engine lib. The one build function: the CLI, CI and the server all call it. Pure: the bundler
// is an argument.
declare function buildVersion(
  files: VersionSource['files'],
  bundler: Bundler,
): Promise<Result<Built, readonly string[]>>;

interface Built {
  readonly bundle: Uint8Array;
  readonly hash: string; // the content hash of `bundle`, which `boxxy build` prints
}

// The ports. `Bundler` lives in the model lib: it turns source files into one module, and refuses
// an import outside the allowed list. `Versions`, `Evaluator` and `EvaluatorHost` live in the
// engine lib, beside the types they return, because the model lib can't import the engine's
// `Evaluation` or the kit's `Fault`. Adapters: a bundler on Bun and a child process, wired by the
// server and the CLI; in-memory fakes that call `evaluate` directly, in the repo's tests.
interface Versions {
  // Builds the source with `buildVersion`, loads the bundle in an evaluator, runs
  // `checkDeployment` there, and stores the bundle.
  put(source: VersionSource): Promise<Result<Version, readonly PutFault[]>>;
  find(hash: string): Version | null; // null once the bundle is no longer stored
}

type PutFault =
  | Fault // the kit's check
  | { readonly kind: 'build-failed'; readonly messages: readonly string[] } // the bundler's refusals
  // After the check, the evaluator names each path that a recipe's `deploymentFile()` settings
  // hold, and the put reports each one the source lacks.
  | { readonly kind: 'missing-deployment-file'; readonly recipe: string; readonly path: string }
  // every draft (`commit: null`); the server maps it to a declared error
  | { readonly kind: 'drafts-unavailable' };

interface VersionSource {
  readonly commit: string | null; // null for a draft
  readonly files: ReadonlyMap<string, Uint8Array>; // source files, path to bytes
}

interface Version {
  readonly hash: string; // the content hash of the built bundle, plug-in code included, and `files`
  // the checked deployment as data: item types, recipes, reporter bindings, limits, pools, and
  // the contracts the check returns; the flows and schemas stay in the evaluator
  readonly manifest: DeploymentManifest;
  // each file a recipe's `deploymentFile()` settings name, a folder as each file under it: path to
  // text, read from the source at the put
  readonly files: ReadonlyMap<string, string>;
}

interface Evaluator {
  // looks up the item's type in the version, and calls `evaluate` in that version's process
  evaluate(request: EvaluateRequest): Promise<Evaluation>; // Evaluation: the engine
  // parses a start's settings, an outcome's value, a filing's fields or a message's value with the
  // version's schema
  parse(request: ParseRequest): Promise<Result<unknown, readonly string[]>>;
}

// Starts the evaluator for one version, which then answers a check, an evaluation or a parse.
interface EvaluatorHost {
  start(load: { readonly bundle: Uint8Array; readonly installed: Installed }): EvaluatorProcess;
}

// model lib: what an item records, set when it is filed. `pinned.version` is the version hash of
// a draft.
type ItemVersion = { readonly kind: 'live' } | { readonly kind: 'pinned'; readonly version: string };
```

## Constraints

**Versions**

- The server builds every bundle itself, from source files: a commit's for the live version, and the
  files a caller puts for a draft. The hash is always the server's.
- A deployment imports the kit, published plug-ins' declaration entries, zod and its own files. A
  bundle that imports anything else fails the put. The bundle holds every import but the kit and
  zod, which resolve to the evaluator's own copies.
- An item's version is set when the item is filed, and no call changes it. An item on `live` is
  evaluated under whichever version is live, so a merged change or a revert moves it. Before a
  change merges, [the plan](./dev-loop.md) shows each open item on `live` that it would change.
- Limits and pools come from the live version for every item, and a pool's `order` runs in the live
  version's evaluator.
- An attempt records the hash of the version it was claimed under, and its result is parsed with
  that version's schema. The server keeps a version's bundle stored while an open item is pinned to
  it or an attempt claimed under it is unsettled, and loads it again after a restart.
- The server holds 20 drafts at most, and refuses a put past that. A draft expires 24 hours after it
  is put.
- An item pinned to a draft that has expired holds with the reason `draft expired`, and gets no
  further evaluation.
- A source that fails the build or the check stores nothing, and the live version stays. A
  `deploymentFile()` setting that names a path the source lacks fails the put with
  `missing-deployment-file`.
- A stored value is never parsed again, so a flow reads a field that a later version added as absent
  from an older result or message. [The check](../../architecture/kit.md#the-check) lets a live step's outcome, and a message a
  live flow receives, gain only an optional field with no default.

**The evaluator**

- The server runs deployment code only in an evaluator: a child process with an empty environment,
  no store handle and no credential. It gets each request's data over its pipe and nothing else. It
  reads no file but its bundle, and starts no process.
- The server starts every evaluator with no network access and no filesystem beyond its bundle. On
  a host that can't give both, the server loads the live version, which is reviewed code, and
  refuses every draft put with a declared error. Until the [open question](#open-questions) is
  settled, `Versions.put` returns `drafts-unavailable` for every draft.
- Before it loads a bundle, the evaluator removes `Date`, the timers, `Math.random`, `fetch` and
  `performance.now`, so a flow that reaches for one throws and holds as `threw`, never takes a
  silent wrong branch.
- No state carries from one evaluation to the next. A module-level value set in one evaluation is
  absent in the next, so the same request gets the same answer in a warm evaluator.
- One evaluator runs per loaded version. The server kills an evaluator that passes 100 ms on one
  evaluation or one parse, or 2 seconds on a load, and starts another for the next request.
- An evaluation that was killed is a `timed-out` fault for its item, and a flow that throws is a
  `threw` fault. The item holds, and the engine's loop carries on with the next item.
- A parse of a `done` value that was killed at the time limit settles the attempt as `failed`.

## Decisions

- **Each item records the version it runs on, set at filing and never changed.** With this field,
  the owner tries a draft on chosen items with one draft put and one try. A split of new items
  between two variants is a route between two merged flows, inside one version, so a version is
  never split between items. The owner gets no staged rollout: to roll back, the owner reverts the
  deployment commit.
- **The server builds each bundle itself.** A deployment needs no build step of its own.

## Designer's calls and assumptions

- **Deployment code runs in a child process.** A draft is code nobody reviewed, and a time limit
  inside the server's process stops only synchronous code. The option turned down is a `node:vm`
  context in the server's process.
- **An evaluator answers one evaluation in under 1 ms, the pipe included.** In the
  [flow evaluation spike](https://github.com/zgeoff/boxxy/tree/spike/flow-evaluation/docs/spikes/flow-evaluation),
  20,000 items of 20 entries refreshed in 3.2 seconds through one warm child process, with a round
  trip of 144 µs at p50 and under 1 ms at p99, and a child spawned and loaded in 3.5 to 7 ms. The
  builder keeps a benchmark of the refresh at 20,000 items through the child process. When it passes
  60 seconds, the builder sends items to the evaluator in batches, and says so in the pull request.
- **Each evaluation runs in a fresh context inside the evaluator,** such as a new `node:vm` context
  at about 0.2 ms, with the globals removed inside it. A warm evaluator in the spike carried a
  module-level counter into the next evaluation and changed its answer. The spike measured the
  context but didn't run it end to end, so the builder tests both example flows in it first. When
  the context can't hold the removed globals, the builder starts a new evaluator per evaluation and
  says so in the pull request. The option turned down is trusting flows to keep no module state.
- **Assumes a loaded bundle costs about 10 KB of an evaluator's memory.** Measured on Bun 1.4.3. A
  removed version's evaluator exits, which frees that memory.

## Open questions

- **For the owner: how the server's host denies an evaluator the network and the filesystem.** A
  draft's flow gets an item and its history, and with a connection, or a file it can read and put in
  a report, it could send data out unseen. The flow evaluation spike tried each option on Linux
  under Bun: `bwrap` alone denied both the network and the host's files, at 3.5 to 23 ms more per
  spawn; `unshare -rn` denied the network only; Node's `--permission` has no network control, and
  its docs say it doesn't stop malicious code. An egress rule with a read-only empty root is another
  way. Until it is settled, the server refuses every draft, and loads live commits only.

## Builder decides

- The names of internal functions and files.
- Whether the bundler and the child process share one adapter package.
- The shape of `DeploymentManifest`, `EvaluateRequest` and `ParseRequest`, provided they are plain
  data.

## Out of scope

- What an evaluation returns, and how its result is stored: [the engine](./engine.md).
- Putting a draft, the plan and the try: [developing a deployment](./dev-loop.md).
- The check a version must pass: [the kit](../../architecture/kit.md#the-check).
