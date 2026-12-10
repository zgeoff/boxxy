import { expect, test } from 'bun:test';
import { z } from 'zod';
import { defineReporter } from './define-reporter.ts';
import { hostReporter } from './host-reporter.ts';
import type { Delivery } from './types.ts';

test("it delivers with the binding's settings as the reporter's schema parses them", async () => {
  const chatMessage = defineReporter({
    name: 'chat-message',
    settings: z.object({ channel: z.string(), mention: z.boolean().default(false) }),
  });

  const posted: { delivery: Delivery; settings: unknown }[] = [];

  const port = hostReporter(chatMessage, (delivery, context) => {
    posted.push({ delivery, settings: context.settings });

    return Promise.resolve({ kind: 'delivered' });
  });

  const delivery: Delivery = {
    kind: 'report',
    sequence: 41,
    item: 'bx-1',
    itemType: 'bug',
    key: 'landed',
    report: 'landed',
    value: { commit: '9f2c1ab' },
  };

  const answer = await port.deliver(delivery, { channel: 'landed' });

  expect({ answer, posted }).toStrictEqual({
    answer: { kind: 'delivered' },
    posted: [{ delivery, settings: { channel: 'landed', mention: false } }],
  });
});

test('it names the reporter it hosts', () => {
  const chatMessage = defineReporter({ name: 'chat-message', settings: z.object({}) });
  const port = hostReporter(chatMessage, () => Promise.resolve({ kind: 'delivered' }));

  expect(port.reporter).toBe(chatMessage);
});
