import { expect, test } from 'bun:test';
import { formatTry } from './format-try.ts';

test('it labels a fresh try with its own item and omits the original column', () => {
  const output = formatTry({
    filed: { try: 'new', item: 'try/new', version: 'abc', from: null, at: null },
    state: { live: false, verdict: { kind: 'end', reason: 'failed' } },
    settled: [
      { key: 'draft', input: {}, outcome: 'failed', minutes: 0.5, usage: { kind: 'unavailable' } },
    ],
    compared: [],
  });

  expect(output).toStrictEqual(
    'try/new · draft\n\n             Try\n  Outcome    failed\n  Duration   30s',
  );
});

test('it marks a closed copy whose last evaluation held an unmatched run', () => {
  const output = formatTry({
    filed: { try: 'copy', item: 'try/copy', version: 'abc', from: 'book', at: 'bind' },
    state: { live: false, verdict: { kind: 'hold', reason: 'no ink' } },
    settled: [
      { key: 'bind', input: {}, outcome: 'failed', minutes: 1, usage: { kind: 'unavailable' } },
    ],
    compared: [],
  });

  expect(output).toStrictEqual(
    'try/copy · closed · last verdict · hold · no ink\n\nbook · bind\n\n             Try\n  Outcome    failed\n  Duration   60s',
  );
});

test('it reports no changes when the paired outcome values agree', () => {
  const output = formatTry({
    filed: { try: 'copy', item: 'try/copy', version: 'abc', from: 'book', at: 'proof' },
    state: { live: false, verdict: { kind: 'end', reason: 'printed' } },
    settled: [
      { key: 'proof', input: {}, outcome: 'printed', minutes: 1, usage: { kind: 'unavailable' } },
    ],
    compared: [
      {
        key: 'proof',
        past: { input: {}, outcome: 'printed', minutes: 1, usage: { kind: 'unavailable' } },
        valueDiff: [],
      },
    ],
  });

  expect(output).toStrictEqual(
    [
      'book · proof',
      '',
      '             Original    Try',
      '  Outcome    printed     printed',
      '  Duration   60s         60s',
      '',
      '  Changed    none',
    ].join('\n'),
  );
});

test('it pairs by key and distinguishes unknown usage from zero for a live try', () => {
  const output = formatTry({
    filed: { try: 'trial', item: 'try/trial', version: 'abcd', from: 'book', at: 'proof' },
    state: { live: true, verdict: { kind: 'waiting' } },
    settled: [
      {
        key: 'cover',
        input: {},
        outcome: 'printed',
        minutes: 0.001,
        usage: { kind: 'reported', models: [], cost: null },
      },
      { key: 'proof', input: {}, outcome: 'printed', minutes: 1, usage: { kind: 'unavailable' } },
    ],
    compared: [
      {
        key: 'proof',
        valueDiff: ['', 'pages[0]'],
        past: {
          input: {},
          outcome: 'cancelled',
          minutes: 0,
          usage: {
            kind: 'reported',
            cost: null,
            models: [
              {
                model: 'small',
                provider: 'local',
                inputTokens: 80,
                outputTokens: 21,
                cacheReadInputTokens: 10,
                cacheWriteInputTokens: 0,
              },
            ],
          },
        },
      },
    ],
  });

  expect(output).toStrictEqual(
    [
      'try/trial · waiting',
      '',
      'book · cover',
      '',
      '             Try',
      '  Outcome    printed',
      '  Duration   <1s',
      '  Tokens     0',
      '',
      'book · proof',
      '',
      '             Original     Try',
      '  Outcome    cancelled    printed',
      '  Duration   0s           60s',
      '  Tokens     101          unknown',
      '',
      '  Changed    (whole value), pages[0]',
    ].join('\n'),
  );
});
