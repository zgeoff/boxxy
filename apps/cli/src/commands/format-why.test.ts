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
      {
        key: 'proof',
        state: 'used-up',
        pool: null,
        ahead: null,
        limits: [],
        returned: null,
        returnedDetail: null,
        pausedUntil: null,
      },
    ],
    faults: [],
  });

  expect(output).toStrictEqual('print · hold · press jammed\n\n  proof   held · boxxy run retry');
});

test('it shows the last returned reason and its detail beside a queued run', () => {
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
        returned: 'not-now',
        returnedDetail: 'the host is down',
        pausedUntil: null,
      },
    ],
    faults: [],
  });

  expect(output).toStrictEqual(
    'print · waiting\n\n  proof   queued · 0 ahead · last returned not-now: the host is down',
  );
});

test('it shows the last returned reason alone for a return with no detail', () => {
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
        returned: 'lost',
        returnedDetail: null,
        pausedUntil: null,
      },
    ],
    faults: [],
  });

  expect(output).toStrictEqual(
    'print · waiting\n\n  proof   queued · 0 ahead · last returned lost',
  );
});

test('it shows when the pause of the pool ends beside a queued run with no return', () => {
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
        returned: null,
        returnedDetail: null,
        pausedUntil: '2026-03-03T10:15:00.000Z',
      },
    ],
    faults: [],
  });

  expect(output).toStrictEqual(
    'print · waiting\n\n  proof   queued · 0 ahead · pool paused until 2026-03-03T10:15:00.000Z',
  );
});

test('it keeps a returned detail that holds a newline on its own line', () => {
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
        returned: 'not-now',
        returnedDetail: 'the host is down\nsince noon',
        pausedUntil: null,
      },
    ],
    faults: [],
  });

  expect(output.split('\n')).toHaveLength(3);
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
        returnedDetail: null,
        pausedUntil: null,
      },
      {
        key: 'bind',
        state: 'wanted',
        pool: null,
        ahead: null,
        limits: [],
        returned: null,
        returnedDetail: null,
        pausedUntil: null,
      },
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

test('it prints each control character in an awaited message and its report as its escape', () => {
  const output = formatWhy({
    flow: 'print',
    version: 'abc',
    trigger: 4,
    reads: [],
    awaits: [
      {
        message: 'approval\u007F',
        schema: null,
        report: { key: 'ask/1', name: 'question\u001B', value: { text: 'Colour\u007F?' } },
      },
    ],
    verdict: { kind: 'waiting' },
    wanted: [],
    faults: [],
  });

  expect(output).toStrictEqual(
    [
      'print · waiting',
      '',
      `  Waiting for message ${String.raw`approval\u007f`} · ${String.raw`question\u001b: {"text":"Colour\u007f?"}`}`,
    ].join('\n'),
  );
});
