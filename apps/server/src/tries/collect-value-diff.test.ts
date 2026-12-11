import { expect, test } from 'bun:test';
import { collectValueDiff } from './collect-value-diff.ts';

test.each<{ case: string; left: unknown; right: unknown; paths: string[] }>([
  {
    case: 'two equal objects',
    left: { count: 1, sections: [1, 2] },
    right: { count: 1, sections: [1, 2] },
    paths: [],
  },
  {
    case: 'a nested field that differs',
    left: { pullRequest: { head: 'a1', number: 7 } },
    right: { pullRequest: { head: 'b2', number: 7 } },
    paths: ['pullRequest.head'],
  },
  {
    case: 'a field only one side has',
    left: { count: 1 },
    right: { count: 1, words: 2 },
    paths: ['words'],
  },
  {
    case: 'an array item that differs',
    left: { sections: ['intro', 'tides'] },
    right: { sections: ['intro', 'moon'] },
    paths: ['sections.1'],
  },
  { case: 'a longer array', left: ['intro'], right: ['intro', 'moon'], paths: ['1'] },
  { case: 'two texts that differ', left: 'old', right: 'new', paths: [''] },
  { case: 'an object and null', left: { count: 1 }, right: null, paths: [''] },
])('it gives the paths of $case', (row) => {
  expect(collectValueDiff(row.left, row.right)).toStrictEqual(row.paths);
});
