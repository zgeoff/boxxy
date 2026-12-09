import { expect, test } from 'bun:test';
import { usageSchema } from './usage-schema.ts';

test.each(['charged', 'list-price'])('it parses a reported usage priced as %s', (basis) => {
  const result = usageSchema.safeParse({ kind: 'reported', models: [], cost: { usd: 1.5, basis } });

  expect(result.data).toStrictEqual({ kind: 'reported', models: [], cost: { usd: 1.5, basis } });
});

test('it rejects a reported usage whose cost basis is neither charged nor list-price', () => {
  const result = usageSchema.safeParse({
    kind: 'reported',
    models: [],
    cost: { usd: 1.5, basis: 'estimated' },
  });

  expect(result.error?.issues).toPartiallyContain({ path: ['cost', 'basis'] });
});

test('it parses an unavailable usage', () => {
  const result = usageSchema.safeParse({ kind: 'unavailable' });

  expect(result.data).toStrictEqual({ kind: 'unavailable' });
});
