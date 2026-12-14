<div align="center">
  <h1>boxxy</h1>

  <p>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="./docs/README.md">Documentation</a> •
    <a href="#usage">Usage</a> •
    <a href="#features">Features</a> •
    <a href="#packages">Packages</a>
  </p>
</div>

**boxxy** is a durable workflow engine ^_^

Write your workflows in TypeScript. boxxy figures out what to run next, runs it and keeps track of
what it cost.

## Usage

### In TypeScript

Outline an essay, give the outline to two writers and keep whichever draft you get first.

```ts
export const essayFlow = defineFlow({
  name: 'essay',
  input: z.object({
    topic: z.string().min(1),
    words: z.number().int().positive(),
  }),
  steps: { outline, quick: draft, careful: draft },
  recipes: { outline: outlineV1, quick: quickDraftV1, careful: carefulDraftV1 },
  async run(item, steps) {
    const outlined = await steps.outline.start('outline/1', item.fields);

    if (outlined.outcome === 'refused') {
      return hold(outlined.value.reason);
    }

    const input = { topic: item.fields.topic, sections: outlined.value.sections };

    const quick = steps.quick.start('draft/quick', input);
    const careful = steps.careful.start('draft/careful', input);

    const winner = await first([quick, careful]);

    quick.cancel();
    careful.cancel();

    return end('drafted', { text: winner.result.value.text });
  },
});
```

See the [full example](./examples/deployment/src/flows/essay-flow.ts) for the steps, recipes and
workers.

### From the shell

Use the [CLI](./apps/cli/README.md) to ask for an essay.

```sh
boxxy item file --type essay --key octopuses \
  --title "On being an octopus" \
  --fields '{"topic":"Octopus intelligence","words":1500}'
```

What's holding it up?

> **Preview** We've proposed the two `--human` displays below. Omit `--human` for JSON.

```console
$ boxxy why octopuses --human
essay · waiting

  draft/quick     running
  draft/careful   queued · 3 ahead
```

Save the essay's history for your tests.

```sh
boxxy history pull octopuses > octopuses.json
```

### Trying things out

With [drafts enabled](./docs/architecture/work/tries.md), change the recipe and try it on the same
outline. Run these commands from your deployment's root.

```console
$ boxxy check
{"version":"f4ad","faults":[],"bindings":[]}

$ boxxy draft put --base-commit "$(git rev-parse HEAD)"
{"draft":"d_7c1e","version":"f4ad","expiresAt":"2026-12-14T12:00:00Z"}

$ boxxy try --draft d_7c1e --from octopuses --at draft/quick
{"try":"t_91c2","item":"try/t_91c2"}
```

How'd we do?

```console
$ boxxy try get t_91c2 --human
octopuses · draft/quick

             Original    Try
  Outcome    drafted     drafted
  Duration   45s         15s

  Changed    text
```

## Features

- **[Durable workflows](./docs/architecture/work/flow-replay.md).** After a restart, reload your
  deployment to pick up where you left off.
- **[Workers](./libs/kit/README.md).** Run functions, commands or Claude agents, or bring your own.
- **[Recipes](./examples/deployment/src/flows/essay-flow.ts).** Change the model, prompt or worker
  without touching `run`.
- **[Scheduling](./docs/architecture/work/scheduling.md).** Set priorities and concurrency limits in
  TypeScript.
- **[Sessions](./docs/architecture/work/attempts.md).** Give an agent a fresh start or pick up an
  earlier conversation, files and all.
- **[Tries](./docs/architecture/work/tries.md).** Rerun past work on a draft and compare results,
  time and token usage side by side.
- **[Testing](./packages/testing/README.md).** Test offline with fixtures or real run histories.
- **[MCP](./docs/architecture/overview.md).** Let agents file work, retry runs and compare tries.

## Packages

| Package                                                           | What you can do                           |
| ----------------------------------------------------------------- | ----------------------------------------- |
| [`@boxxy/kit`](./libs/kit/README.md)                              | Write workflows, workers and plug-ins     |
| [`@boxxy/testing`](./packages/testing/README.md)                  | Test workflows without a server           |
| [`@boxxy/cli`](./apps/cli/README.md)                              | Build deployments and talk to your server |
| [`@boxxy/server`](./apps/server/README.md)                        | Run your own boxxy server                 |
| [`@boxxy/worker-agent-sdk`](./plugins/worker-agent-sdk/README.md) | Run Claude agents                         |
| [`@boxxy/worker-process`](./plugins/worker-process/README.md)     | Run arbitrary commands                    |
| [`@boxxy/github`](./plugins/github/README.md)                     | Merge pull requests                       |
| [`@boxxy/reporter-jsonl`](./plugins/reporter-jsonl/README.md)     | Write reports to a file                   |
| [`@boxxy/sink-jsonl`](./plugins/sink-jsonl/README.md)             | Write the event record to a file          |

## Documentation

Read the [docs](./docs/README.md) to see how boxxy runs your workflows.
