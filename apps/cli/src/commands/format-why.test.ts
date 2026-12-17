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
    wanted: [
      { key: 'proof', state: 'used-up', pool: null, ahead: null, limits: [], returned: null },
    ],
  });

  expect(output).toStrictEqual('print · hold · press jammed\n\n  proof   out of attempts');
});

test('it shows the last returned reason beside a used-up step', () => {
  const output = formatWhy({
    flow: 'triage',
    version: 'abc',
    trigger: 6,
    reads: [],
    awaits: [],
    verdict: { kind: 'hold', reason: 'returns used up', key: 'triage/1' },
    wanted: [
      {
        key: 'triage/1',
        state: 'used-up',
        pool: null,
        ahead: null,
        limits: [],
        returned: 'host-unavailable',
      },
    ],
  });

  expect(output).toStrictEqual(
    'triage · hold · returns used up\n\n  triage/1   out of attempts · last returned host-unavailable',
  );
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
        returned: null,
      },
      { key: 'bind', state: 'wanted', pool: null, ahead: null, limits: [], returned: null },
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

test('it shows the last returned reason beside a waiting step', () => {
  const output = formatWhy({
    flow: 'triage',
    version: 'abc',
    trigger: 5,
    reads: [],
    awaits: [],
    verdict: { kind: 'waiting' },
    wanted: [
      {
        key: 'triage/1',
        state: 'wanted',
        pool: 'triage',
        ahead: 0,
        limits: [],
        returned: 'host-unavailable',
      },
    ],
  });

  expect(output).toStrictEqual(
    'triage · waiting\n\n  triage/1   queued · 0 ahead · last returned host-unavailable',
  );
});
