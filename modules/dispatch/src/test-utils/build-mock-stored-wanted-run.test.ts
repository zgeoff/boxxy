import { expect, test } from 'bun:test';
import { buildMockStoredWantedRun } from './build-mock-stored-wanted-run.ts';

test('it builds a wanted run of a fresh item in a pool', () => {
  expect(buildMockStoredWantedRun()).toStrictEqual({
    item: expect.any(String),
    key: expect.any(String),
    step: expect.any(String),
    recipe: expect.any(String),
    input: expect.anything(),
    continues: null,
    fields: expect.any(Object),
    itemType: expect.any(String),
    try: false,
    ranWith: expect.any(Object),
    wantedAt: expect.any(Number),
    pool: expect.any(String),
    sortKey: expect.any(Array),
    attempt: 1,
    version: expect.any(String),
    flow: expect.any(String),
    stale: false,
  });
});

test('it takes an override over a default', () => {
  expect(buildMockStoredWantedRun({ stale: true }).stale).toBe(true);
});
