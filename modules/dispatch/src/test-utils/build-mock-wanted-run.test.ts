import { expect, test } from 'bun:test';
import { buildMockWantedRun } from './build-mock-wanted-run.ts';

test('it builds a wanted run in a pool', () => {
  expect(buildMockWantedRun()).toStrictEqual({
    item: expect.any(String),
    key: expect.any(String),
    step: expect.any(String),
    recipe: expect.any(String),
    input: expect.anything(),
    continues: null,
    fields: expect.any(Object),
    wantedAt: expect.any(Number),
    pool: expect.any(String),
    sortKey: expect.any(Array),
  });
});

test('it takes an override over a default', () => {
  expect(buildMockWantedRun({ pool: null }).pool).toBeNull();
});
