# Item sources

- **Decision records:** [0003](../decisions/0003-deployment-in-git-levers-as-facts.md),
  [0005](../decisions/0005-the-core-stays-generic.md),
  [0021](../decisions/0021-server-middleware-names-and-checks-callers.md)

You can declare a source in a deployment, to turn an outside event into items, but the server never
runs one. With this design, the server runs them. A plug-in's server part feeds events in, the live
deployment's sources return the items to file, and the server files them. boxxy never interprets an
event, and never stores one.

## Shape

```mermaid
flowchart LR
  outside[outside system] --> feed[plug-in feed]
  feed -->|"deliver(payload)"| server
  server -->|"payload, live keys"| source["source, in the evaluator"]
  source -->|filings| server
  server -->|"items, item.filed"| store[(work store)]
  server -->|"filed, retry or refused"| feed
```

## Contracts

The examples use an invented plug-in that checks the links of a website.

Declare the event in the plug-in's main entry:

```ts
export const linkBroken = {
  kind: 'event',
  name: 'link-broken',
  payload: z.object({ linkID: z.string(), checkID: z.string() }),
} as const satisfies AnyEvent;

export const linksPlugin = definePlugin({ name: 'links', events: [linkBroken] });
```

Declare a source on that event in the deployment:

```ts
export const brokenLink = defineSource({
  name: 'broken-link',
  on: linkBroken,
  file: ({ payload, live }) => {
    const link = `broken-link/${payload.linkID}/`;

    // an item for this link is open already
    if (live.some((key) => key.startsWith(link))) {
      return [];
    }

    return [{ key: `${link}${payload.checkID}`, type: 'fix', title: 'Fix a link', fields: {} }];
  },
});
```

Feed the event in from the plug-in's `/server` entry:

```ts
export function links(config: LinksConfig): ServerPlugin {
  return {
    plugin: linksPlugin,
    hosts: {},
    functions: {},
    feeds: {
      'link-broken': { start: (deliver) => startLinkChecks(config, deliver) },
    },
  };
}

// inside the feed
await deliver({ linkID: 'l4', checkID: '81' });
// → { kind: 'filed', items: ['broken-link/l4/81'] }
//   or { kind: 'filed', items: [] } when an item for that link is open
//   or { kind: 'retry', reason: 'the server has no live version yet' }
//   or { kind: 'refused', reason: 'the source broken-link refuses the payload: linkID: …' }
```

```ts
// kit module
type AnyEvent = EventTrigger<z.ZodType>;

interface Plugin {
  // …existing fields
  readonly events?: readonly AnyEvent[]; // the events its server part feeds
}

interface CheckInput {
  // …existing fields
  readonly events: readonly string[]; // the names of the events the server's plug-ins feed
}

// What a source's `file` gets. A schedule's firing gets `live` too.
type Fired<Trigger extends SourceTrigger> = {
  // …existing fields: `at`, and `payload` for an event

  // the key of each open item that this source filed
  readonly live: readonly string[];
};

type Fault =
  // …existing members
  // `event` is null for a schedule
  { kind: 'source-never-fires'; source: string; event: string | null };
```

```ts
// server module
interface ServerPlugin {
  // …existing fields
  readonly feeds?: Readonly<Record<string, Feed>>; // one per event name the declaration holds
}
```

```ts
// the kit's `/server` entry, which a plug-in may import
interface Feed {
  // Called once, when the server starts. It returns without waiting for the outside system, and a
  // throw stops the server from starting.
  start(deliver: (payload: unknown) => Promise<Delivered>): RunningFeed;
}

interface RunningFeed {
  stop(): Promise<void>; // after it resolves, the feed delivers nothing
}

type Delivered =
  // every source on the event has run; `items` holds the keys that are new
  | { kind: 'filed'; items: readonly string[] }
  // the same payload can pass later
  | { kind: 'retry'; reason: string }
  // the same payload fails again until the deployment or the plug-in changes
  | { kind: 'refused'; reason: string };
```

```ts
// engine module
interface Evaluator {
  // …existing calls
  fire(request: FireRequest): Promise<Result<readonly Filing[], FlowFault>>;
}

type FlowFault =
  // …existing members
  | { kind: 'payload-refused'; source: string; issues: readonly string[] }
  // the evaluator exited, or couldn't load the bundle
  | { kind: 'evaluator-lost'; message: string };

interface FireRequest {
  version: string;
  source: string;
  at: string;
  payload: unknown;
  live: readonly string[];
}

interface DeploymentManifest {
  // …existing fields
  sources: readonly { name: string; event: string }[];
}

// what a version's check reads of the plug-ins the server hosts
interface Installed {
  // …existing fields
  events: readonly string[];
}
```

## Constraints

Running a source:

- The server fires every source of the live version that waits on the event. It never fires a source
  of a draft.
- A source runs in the evaluator, under the rules and the time limit of a route. The evaluator
  parses the payload with the event's schema before it calls `file`.
- The server handles one delivery at a time, so a source sees every item it filed for the delivery
  before. Sources on one event run one after another.
- One delivery runs its sources and routes its filings on one version, the one that was live when
  the delivery began, so no source sees a deployment change halfway through.
- The filings of one source for one event commit together, or none of them do, because a source that
  sees its first filing open may not return the rest again.
- A filing goes through the same route check and the same write of `item.filed` as a person's
  filing,
  with `filedBy: { by: 'source', source }`. The item then follows the live version, like any item
  that a person files.
- A filing under a key the store holds files nothing, whether or not that item has ended.

Answering the feed:

- The server answers a delivery once every source on the event has committed or failed. One source's
  failure stops no other source.
- The server gives the first of these answers that fits:

  | Answer    | When                                                                                         |
  | --------- | -------------------------------------------------------------------------------------------- |
  | `retry`   | no version is live, the evaluator timed out or was lost, or the store failed                 |
  | `refused` | the payload failed its schema, `file` threw, or a filing named an unknown type or its route failed |
  | `filed`   | every source ran, with no items when none were new or no source waits on the event           |

- The server logs each source that failed, with the event, the source and the reason, whichever
  answer the feed gets. The server leaves the payload out of the log, because it can't tell whether
  the payload holds a secret.
- A feed may safely repeat any payload.

Checking and starting:

- When no hosted plug-in feeds the event of a version's source, the put of that version fails with
  `source-never-fires`. The put fails the same way for a source on a schedule. `boxxy check` counts
  an event as fed when one of the deployment's plug-ins declares it.
- The server refuses to start when two plug-ins declare one event, or when a plug-in's declared
  events and its feeds differ. `boxxy check` faults the first case as a `duplicate`.
- The server starts the feeds last. It stops them first, and finishes the delivery in hand.
- Add an invented feed and source to `examples/deployment`, so `bun verify` can drive a delivery.

Keeping the core generic:

- Keep what an event is about out of every type, name and log line in the core. An event is a name
  and a payload.
- The server stores no event, no feed position and no state for a source. `live` comes from the
  items in the store.

## Decisions

- **The core runs sources, and what they mean stays outside it.** The code that reads the outside
  system is in a plug-in, and the rule for what to file is in the deployment.
  [0005](../decisions/0005-the-core-stays-generic.md)
- **Event sources come first.** Schedules wait until a deployment needs one.

## Designer's calls and assumptions

- **A feed resends, and the server keeps no queue of events.** The feed already reads from a system
  that holds its own history, so a queue would be a second copy. The option turned down stores each
  event and its position in boxxy, and adds a table, a cursor and a cleanup.
- **A source sees the keys of its open items.** Without them, a source can't tell a new problem
  from one that already has an open item, when each event carries a new ID. The store refuses only
  a key it has seen. The option turned down gives a source the whole items, and no source needs
  them yet.
- **A feed's filings skip the middleware.** Middleware names and checks the caller of a call, and a
  delivery is no call: the feed is code that the owner put in the server install, like a worker's
  host. The source is in `filedBy`, so you can tell where an item came from.
- **A source that can never fire fails the put.** Today the check accepts a schedule that nothing
  runs. Its author would wait for items that never come. No deployment that the repo's tests drive
  declares a schedule.

## Accepted risks

- **A source that fails on an event files nothing for it.** The owner sees that the item is missing,
  and
  finds the reason in the server's log. Once the deployment is fixed, the feed's next send of the
  payload files it.
- **A feed that stops working goes unseen by boxxy.** The plug-in logs its own failures, because
  only the plug-in can tell how often its outside system should send something.
- **A delivery can file for a source that a new version has removed.** This happens when someone
  puts a version between the source's run and its commit. The owner sees an extra item, held when
  its
  flow is gone too, and closes it.
- **One slow source delays every feed.** The evaluator's time limit caps each one, and the server
  logs which source passed the limit.

## Builder decides

- How the store finds a source's open items, and whether that needs an index.
- The names of internal functions and files, and the wording of each reason and fault.
- How a filing batch shares code with `fileItem`.

## Out of scope

- Firing a schedule, and catching up after downtime.
- A call for sending an event from an outside program. The program can file an item with
  `item.file`.
- A saved position for a feed, or a record of the events it skipped. A plug-in that needs one keeps
  it itself.
- Running a draft's sources in a try.
