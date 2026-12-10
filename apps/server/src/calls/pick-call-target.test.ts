import { expect, test } from 'bun:test';
import { pickCallTarget } from './pick-call-target.ts';

test.each([
  ['an item', { item: 'item-412', message: 'go-ahead', value: {} }, { item: 'item-412' }],
  ['a run of an item', { item: 'item-412', key: 'build/1' }, { item: 'item-412', run: 'build/1' }],
  ['an item type', { type: 'bug', key: 'bug/1', title: 'Retry' }, { itemType: 'bug' }],
  ['nothing', { commit: '4be1c0de', files: {} }, {}],
])('it names %s that the input names', (_case, input, target) => {
  expect(pickCallTarget(input)).toStrictEqual(target);
});
