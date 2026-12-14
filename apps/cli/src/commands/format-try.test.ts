import { expect, test } from 'bun:test';
import { formatTry } from './format-try.ts';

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
