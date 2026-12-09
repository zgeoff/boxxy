import { expect, test } from 'bun:test';
import type { Run } from '../types.ts';
import { first } from './first.ts';

test('it resolves with the run whose result landed first in the history', async () => {
  const landedLater: Run<string> = Object.assign(Promise.resolve('drafted-a'), {
    key: 'draft/a',
    get: () => 'drafted-a',
    state: () => 'done' as const,
    cancel: () => {},
    [Symbol.for('boxxy.run.landed-at')]: 7,
  });

  const landedSooner: Run<string> = Object.assign(Promise.resolve('drafted-b'), {
    key: 'draft/b',
    get: () => 'drafted-b',
    state: () => 'done' as const,
    cancel: () => {},
    [Symbol.for('boxxy.run.landed-at')]: 3,
  });

  const winner = await first([landedLater, landedSooner]);

  expect(winner).toStrictEqual({ index: 1, result: 'drafted-b' });
});

test('it stays pending while no run holds a result', async () => {
  const noResult: string | undefined = undefined;

  const pending: Run<string> = Object.assign(new Promise<string>(() => {}), {
    key: 'draft/a',
    get: () => noResult,
    state: () => 'none' as const,
    cancel: () => {},
  });

  const settled = await Promise.race([
    first([pending]).then(() => 'settled'),
    new Promise((resolve) => {
      setImmediate(resolve, 'pending');
    }),
  ]);

  expect(settled).toBe('pending');
});
