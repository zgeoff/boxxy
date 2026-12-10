import { expect, test } from 'bun:test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createTempDir } from '@zgeoff/testing/fs';
import invariant from 'tiny-invariant';
import { reporterJsonl } from './reporter-jsonl.ts';

function setupTest() {
  const folder = createTempDir('reporter-jsonl');

  return {
    pathTo: (file: string) => path.join(folder.path, file),
    buildReporter: (filePath: string) => {
      const reporter = reporterJsonl({ path: filePath }).reporters['jsonl-file'];

      invariant(reporter !== undefined, 'the plug-in hosts the jsonl-file reporter');

      return reporter;
    },
    readLines: (filePath: string) => readFileSync(filePath, 'utf8').split('\n'),
  };
}

test('it declares the jsonl-file reporter and hosts it', () => {
  const plugin = reporterJsonl({ path: '/tmp/boxxy-test/reports.jsonl' });

  expect({
    declared: plugin.plugin.reporters?.map((reporter) => reporter.name),
    hosted: Object.keys(plugin.reporters),
  }).toStrictEqual({ declared: ['jsonl-file'], hosted: ['jsonl-file'] });
});

test('it appends each delivery as one JSON line, in the order delivered, and answers delivered', async () => {
  const ctx = setupTest();
  const filePath = ctx.pathTo('reports.jsonl');
  const reporter = ctx.buildReporter(filePath);

  await reporter.deliver(
    {
      kind: 'report',
      sequence: 42,
      item: 'bx-1',
      itemType: 'change',
      key: 'go-ahead',
      report: 'goAhead',
      value: { head: 'abc123' },
    },
    {},
  );

  const answer = await reporter.deliver(
    {
      kind: 'fact',
      fact: {
        sequence: 43,
        item: 'bx-1',
        at: '2026-12-08T09:30:00.000Z',
        version: 'v-hash-1',
        type: 'item.ended',
        try: false,
        reason: 'merged',
        value: null,
      },
    },
    {},
  );

  expect(answer).toStrictEqual({ kind: 'delivered' });

  expect(ctx.readLines(filePath)).toStrictEqual([
    '{"kind":"report","sequence":42,"item":"bx-1","itemType":"change","key":"go-ahead","report":"goAhead","value":{"head":"abc123"}}',
    '{"kind":"fact","fact":{"sequence":43,"item":"bx-1","at":"2026-12-08T09:30:00.000Z","version":"v-hash-1","type":"item.ended","try":false,"reason":"merged","value":null}}',
    '',
  ]);
});

test('it answers retry when the append fails', async () => {
  const ctx = setupTest();
  const reporter = ctx.buildReporter(ctx.pathTo('missing/reports.jsonl'));

  const answer = await reporter.deliver(
    {
      kind: 'report',
      sequence: 42,
      item: 'bx-1',
      itemType: 'change',
      key: 'go-ahead',
      report: 'goAhead',
      value: {},
    },
    {},
  );

  expect(answer).toStrictEqual({ kind: 'retry', reason: expect.any(String) });
});

test('it writes each delivery once when the delivery it answered retry to comes again, then a later one', async () => {
  const ctx = setupTest();
  const filePath = ctx.pathTo('missing/reports.jsonl');
  const reporter = ctx.buildReporter(filePath);

  const first = {
    kind: 'report',
    sequence: 42,
    item: 'bx-1',
    itemType: 'change',
    key: 'go-ahead',
    report: 'goAhead',
    value: {},
  } as const;

  await reporter.deliver(first, {});

  mkdirSync(ctx.pathTo('missing'));

  await reporter.deliver(first, {});

  await reporter.deliver(
    {
      kind: 'report',
      sequence: 44,
      item: 'bx-1',
      itemType: 'change',
      key: 'landed',
      report: 'landed',
      value: {},
    },
    {},
  );

  expect(ctx.readLines(filePath)).toStrictEqual([
    '{"kind":"report","sequence":42,"item":"bx-1","itemType":"change","key":"go-ahead","report":"goAhead","value":{}}',
    '{"kind":"report","sequence":44,"item":"bx-1","itemType":"change","key":"landed","report":"landed","value":{}}',
    '',
  ]);
});

test('it starts a delivery on a new line when the file ends in a line a failed write cut off', async () => {
  const ctx = setupTest();
  const filePath = ctx.pathTo('reports.jsonl');
  const reporter = ctx.buildReporter(filePath);

  writeFileSync(filePath, '{"kind":"report","sequence":42,"item":"bx-1","itemTy');

  await reporter.deliver(
    {
      kind: 'report',
      sequence: 42,
      item: 'bx-1',
      itemType: 'change',
      key: 'go-ahead',
      report: 'goAhead',
      value: {},
    },
    {},
  );

  expect(ctx.readLines(filePath)).toStrictEqual([
    '{"kind":"report","sequence":42,"item":"bx-1","itemTy',
    '{"kind":"report","sequence":42,"item":"bx-1","itemType":"change","key":"go-ahead","report":"goAhead","value":{}}',
    '',
  ]);
});
