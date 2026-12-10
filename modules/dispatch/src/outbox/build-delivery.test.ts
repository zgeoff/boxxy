import { expect, test } from 'bun:test';
import { buildDelivery } from './build-delivery.ts';

test('it delivers a sent report with its item type and value', () => {
  const delivery = buildDelivery(
    {
      sequence: 4,
      type: 'report.sent',
      item: 'bx-1',
      at: '2026-12-08T09:30:00.000Z',
      version: 'v-hash-1',
      try: false,
      key: 'go-ahead/9f2c',
      report: 'goAheadNeeded',
      value: { url: 'https://example.com/pull/412' },
      reporter: 'chat-message',
    },
    { itemType: 'bug', settings: { channel: 'go-ahead' } },
  );

  expect(delivery).toStrictEqual({
    kind: 'report',
    sequence: 4,
    item: 'bx-1',
    itemType: 'bug',
    key: 'go-ahead/9f2c',
    report: 'goAheadNeeded',
    value: { url: 'https://example.com/pull/412' },
  });
});

test("it delivers one of boxxy's own facts whole", () => {
  const fact = {
    sequence: 5,
    type: 'item.ended',
    item: 'bx-1',
    at: '2026-12-08T09:30:00.000Z',
    version: 'v-hash-1',
    try: false,
    reason: 'merged',
    value: null,
  } as const;

  expect(buildDelivery(fact, { itemType: 'bug', settings: {} })).toStrictEqual({
    kind: 'fact',
    fact,
  });
});
