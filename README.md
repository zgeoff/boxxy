<div align="center">
  <h1>boxxy</h1>

  <p>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="./docs/README.md">Documentation</a>
  </p>
</div>

**boxxy** is a durable workflow engine ^_^

Write your workflows in TypeScript. boxxy figures out what to run next, runs it and keeps track of
what it cost.

## Usage

```ts
export const essayFlow = defineFlow({
  name: 'essay',
  input: z.object({
    topic: z.string().min(1),
    words: z.number().int().positive(),
  }),
  steps: { outline, quick: draft, careful: draft },
  recipes: {
    outline: outlineV1,
    quick: quickDraftV1,
    careful: carefulDraftV1,
  },
  async run(item, steps) {
    const outlined = await steps.outline.start('outline', item.fields);

    if (outlined.outcome === 'refused') {
      return hold(outlined.value.reason);
    }

    const input = { topic: item.fields.topic, sections: outlined.value.sections };

    const quick = steps.quick.start('quick', input);
    const careful = steps.careful.start('careful', input);

    const winner = await first([quick, careful]);

    quick.cancel();
    careful.cancel();

    return end('drafted', { text: winner.result.value.text });
  },
});
```

See the [full example](./examples/deployment/src/flows/essay-flow.ts) for the steps, recipes and
workers.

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
