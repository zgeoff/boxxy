import { expect, test } from 'bun:test';
import { formatWhy } from './format-why.ts';

test('it explains a hold when the run has used up its attempts', () => {
  const output = formatWhy({
    flow: 'print',
    version: 'abc',
    trigger: 3,
    reads: [],
    awaits: [],
    verdict: { kind: 'hold', reason: 'press jammed', key: 'proof' },
    wanted: [{ key: 'proof', state: 'used-up', pool: null, ahead: null, limits: [] }],
  });

  expect(output).toStrictEqual('print · hold · press jammed\n\n  proof   out of attempts');
});

test('it distinguishes full limits from missing placement and pending messages', () => {
  const output = formatWhy({
    flow: 'print',
    version: 'abc',
    trigger: 4,
    reads: [],
    awaits: ['approval'],
    verdict: { kind: 'waiting' },
    wanted: [
      {
        key: 'proof',
        state: 'wanted',
        pool: 'press',
        ahead: 0,
        limits: [{ name: 'ink', held: 2, max: 2 }],
      },
      { key: 'bind', state: 'wanted', pool: null, ahead: null, limits: [] },
    ],
  });

  expect(output).toStrictEqual(
    [
      'print · waiting',
      '',
      '  proof   queued · 0 ahead · ink 2/2',
      '  bind    no matching pool',
      '  Waiting for messages · approval',
    ].join('\n'),
  );
});
