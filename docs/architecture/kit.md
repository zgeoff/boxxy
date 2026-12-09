# The kit

A deployment and a plug-in declare their work with the kit, `@boxxy/kit`: a step names a unit of
work and its outcomes, a worker names what can run one, and a recipe binds a step to a worker with
its settings and its rules for a run that fails. Each `define*` function returns plain typed data
and reads no file, clock or environment, so a test loads a deployment's declarations the same way
the server does. The types carry most of the checking: a recipe that a deployment could never run
fails to compile. The rest of the kit, such as flows, item types and the check that runs over a
whole deployment, is still in [the kit design](../design/boxxy/kit.md).

A function is one async function from a step's input to one of its outcomes, which a plug-in
declares and the server hosts. A process is a command that a plug-in runs for a step, declared the
same way.

The kit has two entries. A deployment and a plug-in's declaration entry import `@boxxy/kit`. Only a
plug-in's server entry imports `@boxxy/kit/server`, which holds `hostFunction`, so the code that
runs a function never reaches a deployment's bundle.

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

## Plug-ins

`definePlugin` returns the declaration of a plug-in as it is given. A declaration holds the
plug-in's name, what it brings, such as steps, workers, functions and processes, and the schema of
the settings a deployment gives it. A plug-in's declaration entry holds this, so a deployment
imports it without the code that runs the plug-in.

## Types read back from a declaration

`Input`, `Outcome` and `Settings` read a type off a kit object, as `z.infer` does off a schema, and
each gives the value as its schema parses it. `Outcome` is the union of each outcome's name with its
value, the same shape a flow gets back from a run. `Input` and `Outcome` take a step, or a recipe, a
function or a process for the step it serves. `Settings` takes a recipe, a worker, a function or a
process. `StepResult` is that union for a step alone.
