import { expect, test } from 'bun:test';
import { buildFieldBag } from './build-field-bag.ts';

test('it holds the item fields as text, then the start fields, then the run names', () => {
  expect(
    buildFieldBag({
      itemType: 'bug',
      itemFields: { repo: 'acme/widgets', severity: 2, urgent: false, labels: ['parser'] },
      startFields: { lane: 'fast' },
      step: 'build',
      recipe: 'build-v1',
      worker: 'agent',
      runsOn: 'draft',
    }),
  ).toStrictEqual({
    repo: 'acme/widgets',
    severity: '2',
    urgent: 'false',
    lane: 'fast',
    type: 'bug',
    step: 'build',
    recipe: 'build-v1',
    worker: 'agent',
    version: 'draft',
  });
});

test('it lets a later field win over an earlier one of the same name', () => {
  expect(
    buildFieldBag({
      itemType: 'bug',
      itemFields: { lane: 'slow', step: 'mine' },
      startFields: { lane: 'fast' },
      step: 'build',
      recipe: 'build-v1',
      worker: 'agent',
      runsOn: 'live',
    }),
  ).toStrictEqual({
    lane: 'fast',
    step: 'build',
    type: 'bug',
    recipe: 'build-v1',
    worker: 'agent',
    version: 'live',
  });
});
