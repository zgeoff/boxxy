import { expect, test } from 'bun:test';
import { deploymentFile } from '@boxxy/kit';
import { z } from 'zod';
import { collectDeploymentFiles } from './collect-deployment-files.ts';

interface Row {
  readonly shape: string;

  // the schema of the `prompt` setting, around a `deploymentFile()` schema
  readonly prompt: (file: z.ZodString) => z.ZodType;
  readonly value: unknown;
  readonly paths: readonly string[];
}

test.each<Row>([
  {
    shape: 'a field',
    prompt: (file) => file,
    value: 'prompts/a.md',
    paths: ['prompts/a.md'],
  },
  {
    shape: 'an array',
    prompt: (file) => z.array(file),
    value: ['prompts/a.md', 'prompts/b.md'],
    paths: ['prompts/a.md', 'prompts/b.md'],
  },
  {
    shape: 'a tuple',
    prompt: (file) => z.tuple([z.number(), file]),
    value: [1, 'prompts/a.md'],
    paths: ['prompts/a.md'],
  },
  {
    shape: "a tuple's rest",
    prompt: (file) => z.tuple([z.number()], file),
    value: [1, 'prompts/a.md', 'prompts/b.md'],
    paths: ['prompts/a.md', 'prompts/b.md'],
  },
  {
    shape: "a tuple's omitted slot with a default",
    prompt: (file) => z.tuple([z.number(), file.default('prompts/a.md')]),
    value: [1],
    paths: ['prompts/a.md'],
  },
  {
    shape: 'a record',
    prompt: (file) => z.record(z.string(), file),
    value: { draft: 'prompts/a.md' },
    paths: ['prompts/a.md'],
  },
  {
    shape: "a union's file branch",
    prompt: (file) =>
      z.discriminatedUnion('kind', [
        z.object({ kind: z.literal('file'), value: file }),
        z.object({ kind: z.literal('text'), value: z.string() }),
      ]),
    value: { kind: 'file', value: 'prompts/a.md' },
    paths: ['prompts/a.md'],
  },
  {
    shape: "a union's text branch",
    prompt: (file) =>
      z.discriminatedUnion('kind', [
        z.object({ kind: z.literal('file'), value: file }),
        z.object({ kind: z.literal('text'), value: z.string() }),
      ]),
    value: { kind: 'text', value: 'Draft the note.' },
    paths: [],
  },
  {
    shape: 'an absent optional field',
    prompt: (file) => file.optional(),
    value: undefined,
    paths: [],
  },
  {
    shape: "an absent field's default",
    prompt: (file) => file.default('prompts/a.md'),
    value: undefined,
    paths: ['prompts/a.md'],
  },
  {
    shape: 'a null field with a default',
    prompt: (file) => file.nullable().default('prompts/a.md'),
    value: null,
    paths: [],
  },
  {
    shape: 'a lazy schema',
    prompt: (file) => z.lazy(() => file),
    value: 'prompts/a.md',
    paths: ['prompts/a.md'],
  },
  {
    shape: 'a path named twice',
    prompt: (file) => z.object({ first: file, second: file }),
    value: { first: 'prompts/a.md', second: 'prompts/a.md' },
    paths: ['prompts/a.md'],
  },
])('it collects each deployment file in $shape', (row) => {
  const settings = z.object({ prompt: row.prompt(deploymentFile()) });

  const refs = collectDeploymentFiles([
    { name: 'draft-v1', worker: { settings }, settings: { prompt: row.value } },
  ]);

  expect(refs).toStrictEqual(row.paths.map((path) => ({ recipe: 'draft-v1', path })));
});
