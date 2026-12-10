import { expect, test } from 'bun:test';
import { toBranchPath } from './to-branch-path.ts';

test.each([
  ['main', 'main'],
  ['try/try_3/polish', 'try/try_3/polish'],
  ['try/try_3/part#two', 'try/try_3/part%23two'],
  ['fix/50%?', 'fix/50%25%3F'],
])('it writes the branch %s as the path %s', (branch, expected) => {
  expect(toBranchPath(branch)).toBe(expected);
});
