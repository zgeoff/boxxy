import { expect, test } from 'bun:test';
import type { Usage } from '@boxxy/model';
import { buildMockUsage } from '../test-utils/build-mock-usage.ts';
import { pickUsage } from './pick-usage.ts';

test.each<{ name: string; stored: Usage | null; reported: Usage; picked: Usage }>([
  {
    name: 'a first reading',
    stored: null,
    reported: buildMockUsage({ inputTokens: 10, outputTokens: 1 }),
    picked: buildMockUsage({ inputTokens: 10, outputTokens: 1 }),
  },
  {
    name: 'a higher total',
    stored: buildMockUsage({ inputTokens: 10, outputTokens: 1 }),
    reported: buildMockUsage({ inputTokens: 20, outputTokens: 2 }),
    picked: buildMockUsage({ inputTokens: 20, outputTokens: 2 }),
  },
  {
    name: 'a lower total',
    stored: buildMockUsage({ inputTokens: 20, outputTokens: 2 }),
    reported: buildMockUsage({ inputTokens: 10, outputTokens: 1 }),
    picked: buildMockUsage({ inputTokens: 20, outputTokens: 2 }),
  },
  {
    name: 'unavailable over a reported usage',
    stored: buildMockUsage({ inputTokens: 10, outputTokens: 1 }),
    reported: { kind: 'unavailable' },
    picked: buildMockUsage({ inputTokens: 10, outputTokens: 1 }),
  },
  {
    name: 'unavailable over a reported zero',
    stored: { kind: 'reported', models: [], cost: null },
    reported: { kind: 'unavailable' },
    picked: { kind: 'reported', models: [], cost: null },
  },
  {
    name: 'a reported usage over unavailable',
    stored: { kind: 'unavailable' },
    reported: buildMockUsage({ inputTokens: 10, outputTokens: 1 }),
    picked: buildMockUsage({ inputTokens: 10, outputTokens: 1 }),
  },
])('it picks the usage for $name', (row) => {
  expect(pickUsage(row.stored, row.reported)).toStrictEqual(row.picked);
});
