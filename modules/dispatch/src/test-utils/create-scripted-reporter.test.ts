import { expect, test } from 'bun:test';
import { createScriptedReporter } from './create-scripted-reporter.ts';

test('it answers each delivery with the script, then delivered, and records the deliveries', async () => {
  const reporter = createScriptedReporter([{ kind: 'retry', reason: 'rate limited' }]);

  const delivery = {
    kind: 'report',
    sequence: 3,
    item: 'bx-1',
    itemType: 'bug',
    key: 'landed',
    report: 'landed',
    value: {},
  } as const;

  const answers = [
    await reporter.deliver(delivery, { channel: 'landed' }),
    await reporter.deliver(delivery, { channel: 'landed' }),
  ];

  expect({ name: reporter.reporter.name, answers, deliveries: reporter.deliveries }).toStrictEqual({
    name: 'chat-message',
    answers: [{ kind: 'retry', reason: 'rate limited' }, { kind: 'delivered' }],
    deliveries: [
      { delivery, settings: { channel: 'landed' } },
      { delivery, settings: { channel: 'landed' } },
    ],
  });
});
