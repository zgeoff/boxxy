import { expect, test } from 'bun:test';
import { checkBundle } from './check-bundle.ts';

test.each([
  { title: 'a deployment that passes', extraPool: '', faults: [] },
  {
    title: 'a deployment with a duplicate pool',
    extraPool: ", kit.definePool({ name: 'all', takes: {}, order: () => [] })",
    faults: [{ kind: 'duplicate', of: 'pool', name: 'all' }],
  },
])('#checkBundle returns every report and fact binding of $title', async (row) => {
  const bundle = new TextEncoder().encode(
    [
      "const { z } = require('zod');",
      "const kit = require('@boxxy/kit');",
      "const chat = { name: 'chat', settings: z.object({}) };",
      "const land = kit.defineFlow({ name: 'land', input: z.object({}), steps: {}, recipes: {}, reports: { landed: z.object({}) }, reporters: { landed: { via: chat, settings: {} } }, facts: { 'item.held': [{ via: chat, settings: {} }] }, run: () => kit.end('landed') });",
      "const notes = kit.definePlugin({ name: 'notes', reporters: [chat] });",
      `module.exports = { default: kit.defineDeployment({ plugins: [notes], flows: [land], limits: [], pools: [kit.definePool({ name: 'all', takes: {}, order: () => [] })${row.extraPool}] }) };`,
    ].join('\n'),
  );

  const checked = await checkBundle(bundle);

  expect(checked).toStrictEqual({
    kind: 'checked',
    faults: row.faults,
    bindings: [
      { flow: 'land', report: 'landed', reporter: 'chat' },
      { flow: 'land', report: 'item.held', reporter: 'chat' },
    ],
  });
});

test('#checkBundle refuses a recipe that runs a function no plug-in of the bundle declares', async () => {
  const bundle = new TextEncoder().encode(
    [
      "const { z } = require('zod');",
      "const kit = require('@boxxy/kit');",
      "const summarise = kit.defineStep({ name: 'summarise', input: z.object({ text: z.string() }), outcomes: { summarised: z.object({ summary: z.string() }) } });",
      "const shorten = kit.defineFunction({ name: 'shorten', step: summarise, settings: z.object({}) });",
      "const notes = kit.definePlugin({ name: 'notes', steps: [summarise] });",
      "const recipe = kit.defineRecipe(summarise, { name: 'summarise-v1', worker: kit.fn(shorten), settings: {}, attempts: 1, timeoutMinutes: null });",
      "module.exports = { default: kit.defineDeployment({ plugins: [notes], recipes: [recipe], limits: [], pools: [kit.definePool({ name: 'all', takes: {}, order: () => [] })] }) };",
    ].join('\n'),
  );

  const checked = await checkBundle(bundle);

  expect(checked).toStrictEqual({
    kind: 'checked',
    faults: [{ kind: 'unknown-function', recipe: 'summarise-v1', function: 'shorten' }],
    bindings: [],
  });
});

test('#checkBundle reports a bundle that throws while it loads as a failed load', async () => {
  const bundle = new TextEncoder().encode("throw new Error('broken');");

  const checked = await checkBundle(bundle);

  expect(checked).toStrictEqual({ kind: 'load-failed', message: 'broken' });
});
