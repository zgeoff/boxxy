# The kit

A deployment and a plug-in declare their work with the kit, `@boxxy/kit`: a step names a unit of
work and its outcomes, a worker names what can run one, and a recipe binds a step to a worker with
its settings and its rules for a run that fails. Each `define*` function returns plain typed data
and reads no file, clock or environment, so a test loads a deployment's declarations the same way
the server does. The types carry most of the checking: a recipe that a deployment could never run
fails to compile, and `checkDeployment` returns each fault the types can't see that it can judge
without a server install. A reporter delivers a flow's reports, and the facts a flow binds to it, to
a channel outside boxxy, such as a chat.

A flow is the order of an item's work, and an item type routes each new item to a flow. A source
files items on a schedule or on an event. A limit caps the runs that hold a seat at once, and a pool
queues runs in an order the deployment writes. A deployment gathers its plug-ins and its own
declarations into one object.

A function is one async function from a step's input to one of its outcomes, which a plug-in
declares and the server hosts. A process is a command that a plug-in runs for a step, declared the
same way.

The kit has two entries. A deployment and a plug-in's declaration entry import `@boxxy/kit`. A
plug-in's server entry imports `@boxxy/kit/server`, which holds `hostFunction` and `hostReporter`.
Never import `@boxxy/kit/server` from a deployment, so the code that runs a function or delivers a
report never reaches a deployment's bundle. Dispatch imports the types of a delivery from
`@boxxy/kit/server`.

## Steps and their extensions

A step's outcomes only grow once a version with them is live, because the record and every flow
already rely on them. A deployment adds to a plug-in's step with `extendStep`, which keeps the base
step's name so that the extended step takes the base's place everywhere. `extendStep` takes a
function of the base input and a function of the base outcomes, so the extension starts from the
base schemas and can only add to them by its shape.

The types refuse an extension that removes an input field or an outcome, adds a required field, or
gives an existing field another schema type: the call then asks for a third argument that no value
fills. The types can't see a narrowing inside one schema type, such as a shorter maximum length, so
an extension that narrows that way compiles.

## Workers and recipes

A recipe's settings take the type of its worker's settings schema, so a setting the worker can't
parse fails to compile. Its `again` outcomes take the names of its step's outcomes. `defineRecipe`
writes in the default of 10 returns when the recipe sets none, so every recipe holds its own limit.

A worker's settings schema marks a setting that names a file in the deployment, such as a prompt,
with `deploymentFile()`. The mark lives in the schema's metadata, so it survives the conversion to
JSON Schema that a stored version holds.

## Functions and processes

`fn(handle)` turns a function's declaration into a worker named `fn`, and `proc(handle)` turns a
process's declaration into a worker named `proc`. Every function shares the one worker name, as
every process does, so a limit or a pool counts function work as one kind. The worker carries the
name of the function or the process beside its own, and the step it serves. Neither worker can
continue a run, and each writes its `effects` in, as `write` when the declaration leaves them out.

A recipe whose worker serves one step must run a step of the same name. The types compare the names
alone, because an extended step keeps its base's name and must still accept the plug-in's function
for the base.

Give a function its code with `hostFunction`, in a plug-in's server entry. The code returns an
outcome with its value, and may add `touched`, the ids of the outside things it read or changed,
each as `<system>:<type>:<id>` with the outside system's own id. The `fn` worker copies them into
the attempt's reading, and the record joins the attempt to them, so return them whenever the
function can tell.

Give a process its command and the callback that reads its result with `hostProcess`, from the
process worker's server entry. The kit holds the body's type, `ProcessBody`. Read
[the process worker](./worker-process.md).

## Reporters

`defineReporter` declares a reporter by its name and the schema of its settings, and a flow binds
each of its reports to a reporter with settings. `hostReporter` gives the reporter its code in a
plug-in's server entry. The port it returns parses a binding's settings with the reporter's schema
before the code runs. The port takes one delivery at a time: a report the flow sent, with the item's
type, or one of boxxy's own facts, whole. It answers `delivered`, `retry` or `refused`. Read
[dispatch](./dispatch.md#the-outbox) for what the sender does with each answer.

## Flows

`defineFlow` returns the flow as it is given, typed as `Flow` of the fields its `input` schema
parses, with the types of its reports, its messages and its steps. A flow's recipes take the flow's
steps by handle name, so a recipe bound to another step fails to compile. A flow that declares
reports must bind a reporter to each one. A flow can also bind reporters to the `item.held` and
`item.ended` facts of its items, and the kit takes those two fact types from the model lib.

The kit also types what a flow's `run` function gets. Each step handle's `start` takes the step's
input and gives a run that resolves with the step's outcome union. The tools file items by item type
name, send the flow's reports and read the messages it receives. [The engine](./engine.md) runs the
`run` function and serves every tool.

A flow returns `hold` or `end` as its verdict, and races runs with `first`. `first` picks the run
whose result landed first in the history, from a mark the engine sets on each handle, so it works
only on handles the engine made. Read [the engine](./engine.md#racing) for the mark.

## Item types and routes

An item type is a name, the schema of its items' fields, and either a constant `flow` or a `route`
that picks a flow from the item's key, title and fields, never both. `Flow` is contravariant in its
fields: a flow that reads fewer fields stands where one that reads more is asked for. So a route to
a flow whose input needs a field the item type lacks fails to compile with TS2322. A flow typed with
a union of fields, such as `Flow<Bug | Refactor>`, takes the items of both item types, and a flow
whose input reads no field takes the items of every item type.

`hashKey` gives a 32-bit FNV-1a hash of a key's UTF-8 bytes. A route that splits items between two
flows for an experiment hashes the key, so every evaluator picks the same flow for one item.

## Sources

A source files items from outside any flow. Its trigger is a schedule, made with `schedule`, or an
event with a payload schema. Its `file` function takes the firing and returns the filings. A
schedule source's firing is `{ at }`, and an event source's is `{ at, payload }`, with the payload
parsed by the event's schema. `at` is the firing time as an ISO 8601 string, the form of every time
in the record. The time is an argument, so the function stays pure, and a schedule source builds its
keys and titles from it.

## Limits and pools

A limit and a pool match runs by kit objects: steps, recipes, workers and item types, each one
object or a list. A match can also take only runs of the live version or of a draft, and only items
with given values in their fields. The item types a match names type the item's fields: a pool's
`order` reads `run.item` with those fields, and a field filter on a field that none of those item
types declares fails to compile. A match that names no item type reads the fields as unknown values.
Declare a match inline, or check it with `satisfies Match`: a match typed as `Match` has lost its
item types and field names, so `defineLimit` and `definePool` refuse it. They also refuse a field
filter beside an item type typed as `AnyItemType`, which has lost its field names the same way.

A pool's `order` returns a sort key that sorts ascending, element by element, with `null` last. The
run it reads holds the item's fields, the step and recipe names, and two times in milliseconds since
the epoch: `filedAt`, when the item was filed, and `wantedAt`, when the run's key was first wanted
since its latest retry.

## Plug-ins and deployments

`definePlugin` returns the declaration of a plug-in as it is given. A declaration holds the
plug-in's name, what it brings, such as steps, workers, functions, processes, reporters, recipes,
flows, item types and sources, and the schema of the settings a deployment gives it. A plug-in's
declaration entry holds this, so a deployment imports it without the code that runs the plug-in.

`defineDeployment` returns a deployment as it is given. A deployment lists its plug-ins, its own
steps, recipes, flows, item types and sources beside theirs, its limits and pools, and each
plug-in's settings by plug-in name. The workers, functions, processes and reporters of a deployment
come only from its plug-ins: `defineDeployment` refuses any key that a deployment lacks, such as
`workers`. The check ignores a `workers` key that gets past the types, and a recipe that needs such
a worker faults as `unknown-worker`.

## The check

`checkDeployment` takes a deployment, the live version's contracts, and the names of the workers,
functions, processes and reporters that the server install hosts. It returns the checked deployment,
or every fault it finds at once. It runs no flow, no route and no pool order. Writing a schema as
JSON Schema does run the code inside it, such as a default, a catch or a lazy getter, and the check
throws what that code throws. A settings schema that throws an `Error` while it parses is an
`invalid-settings` fault. The checked deployment holds the steps, recipes, flows, item types and
sources as maps by name, the limits and pools, each plug-in's settings as its schema parsed them,
and the contracts. The engine and dispatch read only the checked deployment.

The check resolves names as follows:

- One object listed in two places, such as a recipe in `recipes` that a flow also binds, is one
  declaration. Two objects under one name, two plug-ins included, are a `duplicate`, and the check
  still returns the faults of each.
- A step that the deployment declares under another step's name extends that step and takes its
  place. A step that only a recipe or a flow names joins the plug-ins' steps.
- The recipes include each recipe a flow binds, and the flows include each item type's constant
  `flow`.
- The checked recipes, flows and constant `flow`s hold the declaration each name resolves to. So an
  extended step takes its base's place in a plug-in's own recipes and flows too.

The check also faults these declarations:

- An item type field named `step`, `recipe`, `worker`, `type` or `version`, as `reserved-field`.
- A recipe whose worker, function or process the server install lacks, as `unknown-worker`,
  `unknown-function` or `unknown-process`.
- A reporter binding to a reporter the server install lacks, as `unknown-reporter`, and a report
  with no reporter, as `report-unbound`.
- A plug-in's settings that its schema refuses or throws on, as `invalid-settings`.

The check compares schemas as JSON Schema. A step's input compares on the input side, because a
start parses it. An outcome and a message compare on the output side, because the record stores what
the parse returned and never parses it again. So an optional outcome field that gains a default
narrows: a stored result lacks the field that the new type promises. A type that JSON Schema can't
express, such as a date or a transform's output, compares as a schema with no constraint. Three
comparisons ask that a schema only grows:

- An extension against its base, as `extension-narrowed`. This catches a narrowing inside one schema
  type, such as a shorter maximum length, which the types of `extendStep` let through.
- Each live step's outcomes against the deployment's, as `outcome-narrowed`, or
  `outcome-field-required` for a new field that is required or has a default.
- Each live flow's `receives` schemas against the deployment's, as `receives-narrowed`.

A schema grows when it keeps every field, enum member and union branch, keeps each field's type,
keeps or loosens each bound, keeps each pattern and format, takes every extra field it took, and
adds only optional fields with no default. The check can't tell whether one pattern takes every
string another takes, so a looser pattern faults too. The comparison fails closed: a keyword it
doesn't model, such as `not`, narrows unless the old schema holds the same value, and so does an
exclusive union whose branches can overlap. A step or a flow whose name the deployment drops leaves
nothing to compare, because nothing stored misreads under a name that no flow uses. A flow that the
deployment keeps with no `receives` receives no message, so each live message narrows.

The contracts carry each step's input and outcomes and each flow's `receives`, as JSON Schema, so
they cross the API as data. Pass the live version's contracts, as its check returned them, to the
next check as `live`. A deployment's own contracts always pass against themselves.

An item type with a constant `flow` faults as `route-mismatch` when the flow's input needs a field
that the item type's parsed fields lack or type otherwise, or when a flow input that refuses extra
fields lacks one of the item type's fields. A field of the flow's input with a default needs nothing
from the item. A route runs no code in the check, so the compiler and the parse at filing are the
only checks of a route's flows. A transform on an item type's field passes the check, because its
output has no JSON Schema, so a flow that can't take its output refuses the item at filing.

The check sees only the flows a deployment lists, its plug-ins list or a constant `flow` names. List
each flow a route returns in `flows`, so the check checks it and the checked deployment holds it.
[The engine design](../design/boxxy/engine.md) holds an item that a route sends to a flow the
version lacks.

`no-pool` faults a flow's handle when no pool's `takes` matches its step, recipe, worker and item
type, by name. A pool's `version` and `item` matches never disqualify it, so a pool that takes the
run only for some items still counts. The check judges a flow for each item type whose constant
`flow` it is. A flow that no constant `flow` names needs a pool for at least one item type with a
route, because the check can't tell which flow a route returns.

The kit exports two helpers that build the faults only a server install can judge. The kit never
calls them.

- `collectRecipeRefusals` asks the plug-in that hosts each recipe's worker, function or process to
  judge it, and turns each reason into `recipe-refused`. It takes each recipe as a version's
  manifest holds it, because [the put](./versions.md#the-put) that calls it has no checked
  deployment, which stays in the evaluator.
- `buildServerImportFaults` turns each module the bundler names that is a plug-in's server entry or
  an adapter into `imports-server-package`.

## Types read back from a declaration

`Input`, `Outcome`, `Settings`, `Item`, `Message` and `Report` read a type off a kit object, as
`z.infer` does off a schema, and each gives the value as its schema parses it. A deployment imports
them through a namespace, as `import type * as boxxy from '@boxxy/kit'`.

- `Input` takes a flow, a step, or a recipe, a function or a process for the step it serves.
- `Outcome` is the union of each outcome's name with its value, the same shape a flow gets back from
  a run. It takes the same step-serving objects as `Input`. `StepResult` is that union for a step
  alone.
- `Settings` takes a recipe, a worker, a function or a process.
- `Item` takes an item type, and gives an item with the item type's name as its literal `type`.
- `Message` and `Report` take a flow and the name of a message it receives or a report it sends.
