import { expect, test } from 'bun:test';
import { buildMockStoredItem } from './build-mock-stored-item.ts';

test('it builds an open live item with the overrides given', () => {
  expect(buildMockStoredItem({ key: 'bx-7', try: 't_1' })).toStrictEqual({
    key: 'bx-7',
    type: 'bug',
    title: 'Fix the parser',
    body: null,
    fields: { repo: 'acme/web' },
    version: { kind: 'live' },
    flow: 'fix',
    filedBy: { by: 'person', who: 'owner' },
    try: 't_1',
    filedAt: 1000,
    copy: null,
    ended: null,
  });
});
