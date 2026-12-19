import { expect, test } from 'bun:test';
import { formatWhy } from './format-why.ts';

test('it names the retry for the key a hold names', () => {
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
    faults: [],
  });

  expect(output).toStrictEqual('print · hold · press jammed\n\n  proof   held · boxxy run retry');
});

test('it shows the last returned reason beside a queued run', () => {
  const output = formatWhy({
    flow: 'print',
    version: 'abc',
    trigger: 5,
    reads: [],
    awaits: [],
    verdict: { kind: 'waiting' },
    wanted: [
      {
        key: 'proof',
        state: 'wanted',
        pool: 'press',
        ahead: 0,
        limits: [],
        returned: 'host-unavailable',
      },
    ],
    faults: [],
  });

  expect(output).toStrictEqual(
    'print · waiting\n\n  proof   queued · 0 ahead · last returned host-unavailable',
  );
});

test('it distinguishes full limits from missing placement, and prints each awaited message with its report', () => {
  const output = formatWhy({
    flow: 'print',
    version: 'abc',
    trigger: 4,
    reads: [],
    awaits: [
      {
        message: 'approval',
        schema: { type: 'object' },
        report: { key: 'ask/1', name: 'question', value: { text: 'Print in colour?' } },
      },
      { message: 'cancel', schema: null, report: null },
    ],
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
    faults: [],
  });

  expect(output).toStrictEqual(
    [
      'print · waiting',
      '',
      '  proof   queued · 0 ahead · ink 2/2',
      '  bind    no matching pool',
      '  Waiting for message approval · question: {"text":"Print in colour?"}',
      '  Waiting for message cancel · no report',
    ].join('\n'),
  );
});

test('it shows the kind and message of each fault that holds the item, each on its own line', () => {
  const output = formatWhy({
    flow: 'print',
    version: 'abc',
    trigger: 5,
    reads: [],
    awaits: [],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    wanted: [],
    faults: [
      { kind: 'timed-out', message: 'the route passed the 100 ms limit' },
      { kind: 'threw', message: 'the press broke\nat line 2' },
    ],
  });

  expect(output).toStrictEqual(
    [
      'print · hold · flow fault',
      '',
      '  Fault · timed-out · the route passed the 100 ms limit',
      `  Fault · threw · the press broke${String.raw`\u000a`}at line 2`,
    ].join('\n'),
  );
});
