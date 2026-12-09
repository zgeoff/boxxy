# Reports and messages

- **Decision records:** [0005](../../decisions/0005-the-core-stays-generic.md)

A flow tells people what they need to know through reports, and hears back through messages. A
report goes out: the flow declares it, sends it from its code under a key, and binds it to a
reporter, a plug-in that delivers it somewhere, such as an agent's session or a chat
channel. A message comes in: the flow declares each message it receives, any caller the server lets in sends
one to an item, and the flow awaits it. The two are independent. A report can name the message that
would answer it, and a message can arrive with no report before it.

boxxy has no word for how work ends for a person, such as a go-ahead before a merge. A deployment
builds each of those from a report and a message.

## Shape

```mermaid
flowchart LR
  flow -->|"reports.x.send"| history[(item history)]
  history -->|"outbox, in order"| reporter[reporter plug-in]
  reporter --> people[a person or a lead agent]
  people -->|"item send"| api[the API]
  api -->|"message entry"| history
  history -->|"messages.next"| flow
```

## Contracts

### A flow that reports and waits

The example waits for a person's go-ahead only when the change touched a path that steers the
system. A function step, `diff`, asks git for the changed paths, so the flow trusts git, never the
agent's own account of its work. `isSteering` is a plain module in the deployment, which several
flows share.

```ts
// the deployment. `build` and `diff` are invented steps; `merge` is @boxxy/github's.
import { isSamePullRequest } from './pull-requests';
import { isSteering } from './steering';

const OWNER = 'owner'; // the caller that the server install's middleware names for the owner's token

const pullRequest = z.object({ repo: z.string(), number: z.number().int() }); // as `merge` takes it

export const landFlow = defineFlow({
  name: 'land',
  input: z.object({ repo: z.string(), spec: z.string() }),
  steps: { build, diff, merge },
  recipes: { build: buildV1, diff: diffV1, merge: mergeV1 },
  reports: {
    goAheadNeeded: z.object({
      url: z.string(),
      pullRequest,
      head: z.string(),
      paths: z.array(z.string()),
      reply: z.literal('goAhead'),
    }),
    landed: z.object({ url: z.string(), commit: z.string() }),
  },
  receives: {
    // names the pull request and the head the answer is about
    goAhead: z.object({ pullRequest, head: z.string(), choice: z.enum(['merge', 'stop']) }),
  },
  reporters: {
    goAheadNeeded: { via: chatMessage, settings: { channel: 'go-ahead' } },
    landed: { via: chatMessage, settings: { channel: 'landed' } },
  },

  async run(item, { build, diff, merge }, { reports, messages }) {
    const built = await build.start('build/1', { spec: item.fields.spec });
    if (built.outcome !== 'built') return hold(built.outcome);
    const { pullRequest, head, url } = built.value;

    const changed = await diff.start(`diff/${head}`, { repo: item.fields.repo, head });
    if (changed.outcome !== 'listed') return hold(changed.outcome);

    if (changed.value.paths.some(isSteering)) {
      const paths = changed.value.paths;
      reports.goAheadNeeded.send(`go-ahead/${head}`, { url, pullRequest, head, paths, reply: 'goAhead' });
      let answer = await messages.next('goAhead'); // pending until someone sends it
      // skip an answer from anyone but the owner, or for another pull request or head
      while (
        answer.by !== OWNER ||
        !isSamePullRequest(answer.value.pullRequest, pullRequest) ||
        answer.value.head !== head
      ) {
        answer = await messages.next('goAhead');
      }
      if (answer.value.choice === 'stop') return end('stopped');
    }

    const merged = await merge.start(`merge/${head}`, { pullRequest, heads: [head], checks: [] });
    if (merged.outcome !== 'merged') return hold(merged.outcome);

    reports.landed.send('landed', { url, commit: merged.value.commit });
    return end('merged');
  },
});
```

```ts
// @boxxy/kit. The flow's declaration and tools, as flows.md defines them, gain these.
interface FlowDeclaration</* …existing parameters */ Reports, Receives> {
  // …existing fields
  readonly reports?: Reports; // Readonly<Record<string, z.ZodObject>>: what the flow sends out
  readonly receives?: Receives; // Readonly<Record<string, z.ZodObject>>: what it accepts
  readonly reporters: { readonly [R in keyof Reports]: ReporterBinding }; // one per report
}

interface FlowTools</* …existing parameters */ Reports, Receives> {
  // …existing fields
  readonly reports: {
    readonly [R in keyof Reports]: { send(key: string, value: z.input<Reports[R]>): void };
  };
  readonly messages: {
    // The nth call in one evaluation resolves with the nth message of that name in the history,
    // and stays pending while the history holds fewer. `by` is the sender: the caller that the
    // server install's middleware named for the call that sent it.
    next<M extends keyof Receives>(name: M): Promise<{ readonly value: z.output<Receives[M]>; readonly by: string }>;
  };
}
```

### A reporter

A plug-in declares a reporter, and hosts its code in the plug-in's `/server` entry, the same split
as a function's. [A flow](./flows.md) binds each of its reports, and boxxy's own `item.held` and
`item.ended` facts about its items, to a reporter.

```ts
// a plug-in's declaration entry
export const chatMessage = defineReporter({
  name: 'chat-message',
  settings: z.object({ channel: z.string() }),
});

// the plug-in's `/server` entry
export const chatMessagePort = hostReporter(chatMessage, async (delivery, { settings }) => {
  await postToChannel(settings.channel, render(delivery));
  return { kind: 'delivered' };
});
```

```ts
// @boxxy/kit
interface Reporter<Name extends string, Settings extends z.ZodObject> {
  readonly name: Name;
  readonly settings: Settings;
}

// @boxxy/kit/server
declare function hostReporter<Settings extends z.ZodObject>(
  reporter: Reporter<string, Settings>,
  deliver: (delivery: Delivery, context: { settings: z.output<Settings> }) => Promise<DeliveryAnswer>,
): ReporterPort;

type Delivery =
  | {
      readonly kind: 'report';
      readonly sequence: number; // the `report.sent` fact's sequence; a reporter drops a repeat
      readonly item: string;
      readonly itemType: string;
      readonly key: string;
      readonly report: string; // the report's name in the flow
      readonly value: unknown; // parsed by the report's schema
    }
  | { readonly kind: 'fact'; readonly fact: Fact }; // Fact: the record

type DeliveryAnswer =
  | { readonly kind: 'delivered' }
  | { readonly kind: 'retry'; readonly reason: string }
  | { readonly kind: 'refused'; readonly reason: string };
```

### Filing an item

`item.file` is the contract procedure, served as `boxxy item file` and the MCP tool `item_file`,
that a caller outside any flow uses to start work, such as a lead agent that heard about a bug. It
takes the same filing a [source](./kit.md#an-item-type-and-a-source) returns, so the CLI, the MCP
tools, a source and a flow's `items.file` all file one shape.

```bash
boxxy item file --type idea --key idea/2026-12-08-login-loop --title 'Login loops on refresh' \
  --fields '{"repo":"acme/web","designMode":"agent",
    "body":"Users on the beta see the login page again after a refresh."}'
```

```ts
const filed = await client.item.file({
  type: 'idea',
  key: 'idea/2026-12-08-login-loop', // the caller's stable key: a repeat files nothing
  title: 'Login loops on refresh',
  fields: {
    repo: 'acme/web',
    body: 'Users on the beta see the login page again after a refresh.',
    designMode: 'agent', // the fields the example deployment's triage step takes
  },
});
// → { item: 'item-412', filed: true }
//   or { item: 'item-412', filed: false } when the key is already filed
//   or error { code: 'fields_refused', message: "The item type 'idea' refuses the fields: …",
//              next: 'boxxy item file --type idea --key … --fields …' }
```

The server parses `fields` with the item type's schema, in the live version, and routes the item
to a flow, as [the engine](./engine.md#routing) defines. The filing writes an `item.filed` fact
whose `filedBy` names the caller and whose `flow` names the flow the route picked.

### Sending a message

`item.send` is a procedure in the contract, so the CLI and the MCP tools send a message the same
way.

```bash
boxxy item send item-388 goAhead \
  --value '{"pullRequest":{"repo":"acme/widgets","number":412},"head":"9f2c1ab","choice":"merge"}'
```

```ts
const value = { pullRequest: { repo: 'acme/widgets', number: 412 }, head: '9f2c1ab', choice: 'merge' };
const sent = await client.item.send({ item: 'item-388', message: 'goAhead', value });
// → { item: 'item-388', message: 'goAhead', sequence: 4411 }
//   or error { code: 'message_unknown', message: "The flow 'land' receives no message 'goAhead'.",
//              next: 'boxxy item get item-388' }
```

## Constraints

**Reports**

- A report's value is parsed by its schema at evaluation. A value the schema refuses is the fault
  `report-refused`, and the item holds.
- A send under a key the history holds a report for sends nothing. A key belongs to one effect for
  the life of an item, as [the engine](./engine.md) defines.
- A sent report writes a `report` history entry and a `report.sent` fact, in the transaction that
  stores the evaluation. The fact holds the value, and the reporter the flow binds the report
  to in the version the item runs on.
- The server delivers to each reporter from the outbox, in `sequence` order and at least once, with
  one stored cursor per reporter, the same way it delivers facts to a sink. A reporter's cursor
  passes every fact it was offered, delivered or not, so facts bound to no reporter never hold it.
- A reporter gets one of boxxy's own facts only when the item's flow binds that fact type to it.
- A reporter that answers `retry` gets the same delivery again. A `refused` answer stops that
  reporter's stream, and the runner's status shows the reporter, the sequence and the reason.
- A report or a fact about a try item is recorded and never delivered to a reporter, so a try
  reaches no real channel. The try's record shows what it would have sent.

**Messages**

- The server parses a message's value with the `receives` schema of the item's flow, in the version
  the item runs on.
- The server refuses a message with a declared error: `message_unknown` for a name the flow doesn't
  receive, `message_refused` for a value the schema refuses, and `item_ended` for an ended item. A
  refusal writes nothing.
- A message writes a `message` history entry and a `message.received` fact in one transaction, and
  adds 1 to the item's change count.
- A message stays in the history for the life of the item. No evaluation consumes it.
- The entry and the fact name who sent the message, as the server install's
  [middleware](./plugins.md#middleware) names the caller, and `messages.next` hands that name to the
  flow as `by`. A flow that must hear from one person, such
  as a go-ahead, skips every message whose `by` is another caller.
- The server install gives each caller its own token, each agent included, so `by` tells an agent
  from the owner. An agent that holds the owner's token sends as the owner. A server install that
  must stop a caller sending at all refuses the call in a middleware.

**The check**

- The check faults a flow's report that the flow binds to no reporter, as `report-unbound`, and
  a binding to a reporter that no plug-in in the server install hosts, as `unknown-reporter`.
- `boxxy check` lists every report and fact binding of every flow with its reporter, so the
  owner sees in one list everything that can reach a person.

## Decisions

- **A report goes out, a message comes in, and nothing pairs them.** A message can answer a report,
  arrive unasked, or arrive from a system the owner doesn't control.
- **A flow binds its reports to reporters,** the way it binds steps to recipes. The deployment has no
  central table of reporters, and everything that decides how one flow runs sits in that flow.
- **boxxy has no approval, sign-off or ending of its own.** Whether work ends silently, with a
  report, or after a person's go-ahead is the deployment's code.
- **An agent never asks a person mid-run.** A step that needs a person ends with an outcome that
  says so, and the flow sends a report and awaits a message.
- **boxxy's own events are facts in the record.** An item held or ended is never a flow's report. A
  reporter can follow those facts.

## Designer's calls and assumptions

- **Reports leave through the outbox.** A report then reaches its reporter in order and at least
  once, through a server restart too. The option turned down is a call to the reporter when the
  report is sent, which a crash between the commit and the call would lose.
- **`next` counts by call order.** A replayed flow then reads the same message at the same await
  without storing a cursor, and a second message reaches the second await. The option turned down
  is the newest message alone, which would give both awaits the second message.
- **Every report must have a reporter.** A report nobody hears is a bug, and the check's list of
  bindings stays complete. The option turned down is an unbound report that nobody receives.
- **A go-ahead reads the changed paths from git,** through a function step. An agent's own list of
  what it changed can miss a file.

## Accepted risks

- **A reporter that refuses stops its stream.** It reaches the owner as reports that stop arriving,
  and the runner's status names the reporter and the sequence. No report is lost: the stream
  resumes from the cursor once the reporter is fixed.
- **A message nobody awaits does nothing.** It reaches the sender as a flow that carries on as if
  unasked. The item's history shows the message.
- **The check compares `receives` with the live version only.** A message stored under an older
  version that the new schema no longer accepts faults the flow when it replays. It reaches the
  owner as a held item whose fault names the message, and the owner edits or closes the item.

## Builder decides

- The names of internal functions and files.
- How the outbox sender serves sinks and reporters, provided each keeps its own cursor.
- The shape of the check's list of bindings.

## Out of scope

- A tool that decides on a report, or brings only the hard ones to a person. It is a reporter and a
  caller of `item.send`, and needs nothing new in the core.
- Batching reports into a digest. A reporter does that itself.
- How a flow's handles work: [flows](./flows.md). The facts: [the facts](./facts.md).
