import { expect, test } from 'bun:test';
import { buildMockStoredItem } from '../test-utils/build-mock-stored-item.ts';
import { buildMockVersion } from '../test-utils/build-mock-version.ts';
import { collectDeliveryBindings } from './collect-delivery-bindings.ts';

test("it collects the item's flow's bindings of a report to the reporter, with their settings", () => {
  const version = buildMockVersion({
    manifest: {
      reporters: [
        { flow: 'fix', report: 'status', reporter: 'chat', settings: { channel: 'builds' } },
        { flow: 'fix', report: 'status', reporter: 'mail', settings: {} },
        { flow: 'triage', report: 'status', reporter: 'chat', settings: { channel: 'triage' } },
        { flow: 'fix', report: 'question', reporter: 'chat', settings: {} },
      ],
    },
  });

  expect(
    collectDeliveryBindings({
      fact: {
        type: 'report.sent',
        sequence: 9,
        at: '2026-12-08T10:00:00.000Z',
        item: 'bx-1',
        version: 'v-hash-1',
        try: false,
        key: 'status/1',
        report: 'status',
        value: { text: 'Built.' },
        reporter: 'chat',
      },
      item: buildMockStoredItem({ key: 'bx-1', type: 'bug', flow: 'fix' }),
      version,
      reporter: 'chat',
    }),
  ).toStrictEqual([{ itemType: 'bug', settings: { channel: 'builds' } }]);
});

test('it collects the bindings of one of boxxy’s own facts by its type', () => {
  const version = buildMockVersion({
    manifest: {
      reporters: [{ flow: 'fix', report: 'item.ended', reporter: 'chat', settings: {} }],
    },
  });

  expect(
    collectDeliveryBindings({
      fact: {
        type: 'item.ended',
        sequence: 9,
        at: '2026-12-08T10:00:00.000Z',
        item: 'bx-1',
        version: 'v-hash-1',
        try: false,
        reason: 'fixed',
        value: null,
      },
      item: buildMockStoredItem({ key: 'bx-1', flow: 'fix' }),
      version,
      reporter: 'chat',
    }),
  ).toStrictEqual([{ itemType: 'bug', settings: {} }]);
});
