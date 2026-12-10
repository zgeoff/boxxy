import { expect, test } from 'bun:test';
import { createScriptedSink } from '@boxxy/dispatch/test-utils/create-scripted-sink';
import { createScriptedWorker } from '@boxxy/dispatch/test-utils/create-scripted-worker';
import { defineFunction, definePlugin, defineReporter, defineStep, defineWorker } from '@boxxy/kit';
import { hostFunction, hostReporter } from '@boxxy/kit/server';
import { z } from 'zod';
import { collectStartRefusals } from './collect-start-refusals.ts';

test('it refuses an empty middleware list', () => {
  expect(collectStartRefusals([], [])).toStrictEqual([
    'middleware is empty: list at least one middleware',
  ]);
});

test('it takes plug-ins that host every name they declare, each name once', () => {
  const draft = defineStep({
    name: 'draft',
    input: z.object({}),
    outcomes: { drafted: z.object({}) },
  });

  const writer = defineWorker({ name: 'writer', settings: z.object({}) });
  const outline = defineFunction({ name: 'outline', step: draft, settings: z.object({}) });
  const chat = defineReporter({ name: 'chat', settings: z.object({}) });
  const worker = createScriptedWorker({ starts: [], readings: [] });

  const refusals = collectStartRefusals(
    [
      {
        plugin: definePlugin({ name: 'writing', workers: [writer], functions: [outline] }),
        hosts: { writer: worker },
        functions: {
          outline: hostFunction(outline, () => Promise.resolve({ outcome: 'drafted', value: {} })),
        },
        sinks: [createScriptedSink('jsonl-file', [])],
      },
      {
        plugin: definePlugin({ name: 'chatting', reporters: [chat] }),
        hosts: {},
        functions: {},
        reporters: {
          chat: hostReporter(chat, () => Promise.resolve({ kind: 'delivered' })),
        },
      },
    ],
    [(_call, next) => next()],
  );

  expect(refusals).toStrictEqual([]);
});

test('it refuses a name that two plug-ins declare, and a declared name with no host', () => {
  const writer = defineWorker({ name: 'writer', settings: z.object({}) });
  const chat = defineReporter({ name: 'chat', settings: z.object({}) });
  const worker = createScriptedWorker({ starts: [], readings: [] });

  const refusals = collectStartRefusals(
    [
      {
        plugin: definePlugin({ name: 'writing', workers: [writer], reporters: [chat] }),
        hosts: { writer: worker },
        functions: {},
        sinks: [createScriptedSink('jsonl-file', [])],
      },
      {
        plugin: definePlugin({ name: 'drafting', workers: [writer] }),
        hosts: {},
        functions: {},
        sinks: [createScriptedSink('jsonl-file', [])],
      },
    ],
    [(_call, next) => next()],
  );

  expect(refusals).toStrictEqual([
    'the worker writer is declared by the plug-ins writing, drafting',
    'the sink jsonl-file is declared by the plug-ins writing, drafting',
    'the plug-in writing declares the reporter chat and hosts none',
    'the plug-in drafting declares the worker writer and hosts none',
  ]);
});

test('it refuses a sink name that one plug-in declares twice', () => {
  const refusals = collectStartRefusals(
    [
      {
        plugin: definePlugin({ name: 'warehouse' }),
        hosts: {},
        functions: {},
        sinks: [createScriptedSink('warehouse', []), createScriptedSink('warehouse', [])],
      },
    ],
    [(_call, next) => next()],
  );

  expect(refusals).toStrictEqual([
    'the sink warehouse is declared by the plug-ins warehouse, warehouse',
  ]);
});
