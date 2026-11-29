import { expect, test } from 'bun:test';
import { formatRefusal } from './format-refusal.ts';

test.each([
  [
    'a problem',
    { code: 'host_unavailable', problem: 'econnrefused', message: 'the broker refused' },
    'host_unavailable (econnrefused): the broker refused',
  ],
  [
    'no problem',
    { code: 'unknown_target', problem: null, message: 'no such target' },
    'unknown_target: no such target',
  ],
])('#formatRefusal writes a refusal with %s as one line', (_title, refusal, line) => {
  expect(formatRefusal(refusal)).toBe(line);
});
