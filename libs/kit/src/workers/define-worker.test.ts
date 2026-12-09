import { expect, expectTypeOf, test } from 'bun:test';
import { z } from 'zod';
import type { Settings } from '../types.ts';
import { defineWorker } from './define-worker.ts';

test('it returns the worker it is given', () => {
  const worker = {
    name: 'agent-session',
    settings: z.object({ model: z.string() }),
    can: { continue: true },
    effects: 'write' as const,
  };

  expect(defineWorker(worker)).toBe(worker);
});

test("it types a worker's name as written, and its settings as its schema parses them", () => {
  const worker = defineWorker({
    name: 'agent-session',
    settings: z.object({ model: z.string(), effort: z.enum(['low', 'high']).default('low') }),
  });

  expectTypeOf(worker.name).toEqualTypeOf<'agent-session'>();

  expectTypeOf<Settings<typeof worker>>().toEqualTypeOf<{
    model: string;
    effort: 'low' | 'high';
  }>();
});
