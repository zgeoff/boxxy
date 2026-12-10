import { expect, test } from 'bun:test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Fact } from '@boxxy/model';
import { createTempDir } from '@zgeoff/testing/fs';
import invariant from 'tiny-invariant';
import { sinkJsonl } from './sink-jsonl.ts';

function setupTest() {
  const folder = createTempDir('sink-jsonl');

  return {
    pathTo: (file: string) => path.join(folder.path, file),
    buildSink: (filePath: string) => {
      const sink = sinkJsonl({ path: filePath }).sinks.at(0);

      invariant(sink !== undefined, 'the plug-in brings one sink');

      return sink;
    },
    readLines: (filePath: string) => readFileSync(filePath, 'utf8').split('\n'),
  };
}

test('it brings one sink named jsonl-file', () => {
  const plugin = sinkJsonl({ path: '/tmp/boxxy-test/facts.jsonl' });

  expect(plugin.sinks.map((sink) => sink.name)).toStrictEqual(['jsonl-file']);
});

test('it appends each fact of a batch as one JSON line, in sequence order, and answers stored', async () => {
  const ctx = setupTest();
  const filePath = ctx.pathTo('facts.jsonl');
  const sink = ctx.buildSink(filePath);

  const facts: readonly Fact[] = [
    {
      sequence: 1,
      item: 'bx-1',
      at: '2026-12-08T09:30:00.000Z',
      version: 'v-hash-1',
      type: 'item.held',
      try: false,
      reason: 'attempts used up',
      key: null,
    },
    {
      sequence: 2,
      item: 'bx-1',
      at: '2026-12-08T09:31:00.000Z',
      version: 'v-hash-1',
      type: 'item.ended',
      try: false,
      reason: 'merged',
      value: null,
    },
  ];

  const answer = await sink.send(facts);

  expect(answer).toStrictEqual({ kind: 'stored' });

  expect(ctx.readLines(filePath)).toStrictEqual([
    '{"sequence":1,"item":"bx-1","at":"2026-12-08T09:30:00.000Z","version":"v-hash-1","type":"item.held","try":false,"reason":"attempts used up","key":null}',
    '{"sequence":2,"item":"bx-1","at":"2026-12-08T09:31:00.000Z","version":"v-hash-1","type":"item.ended","try":false,"reason":"merged","value":null}',
    '',
  ]);
});

test('it appends a later batch after the lines already in the file', async () => {
  const ctx = setupTest();
  const filePath = ctx.pathTo('facts.jsonl');
  const sink = ctx.buildSink(filePath);

  await sink.send([
    {
      sequence: 1,
      item: 'bx-1',
      at: '2026-12-08T09:30:00.000Z',
      version: 'v-hash-1',
      type: 'run.retried',
      try: false,
      key: 'build/1',
      by: 'owner',
    },
  ]);

  await sink.send([
    {
      sequence: 2,
      item: 'bx-1',
      at: '2026-12-08T09:31:00.000Z',
      version: 'v-hash-1',
      type: 'run.retried',
      try: false,
      key: 'build/2',
      by: 'owner',
    },
  ]);

  expect(ctx.readLines(filePath)).toStrictEqual([
    '{"sequence":1,"item":"bx-1","at":"2026-12-08T09:30:00.000Z","version":"v-hash-1","type":"run.retried","try":false,"key":"build/1","by":"owner"}',
    '{"sequence":2,"item":"bx-1","at":"2026-12-08T09:31:00.000Z","version":"v-hash-1","type":"run.retried","try":false,"key":"build/2","by":"owner"}',
    '',
  ]);
});

test('it answers retry when the append fails', async () => {
  const ctx = setupTest();
  const filePath = ctx.pathTo('missing/facts.jsonl');
  const sink = ctx.buildSink(filePath);

  const answer = await sink.send([
    {
      sequence: 1,
      item: 'bx-1',
      at: '2026-12-08T09:30:00.000Z',
      version: 'v-hash-1',
      type: 'run.retried',
      try: false,
      key: 'build/1',
      by: 'owner',
    },
  ]);

  expect(answer).toStrictEqual({ kind: 'retry', reason: expect.any(String) });
});

test('it writes each fact once when the batch it answered retry to is sent again, then a later batch', async () => {
  const ctx = setupTest();
  const filePath = ctx.pathTo('missing/facts.jsonl');
  const sink = ctx.buildSink(filePath);

  const first: readonly Fact[] = [
    {
      sequence: 1,
      item: 'bx-1',
      at: '2026-12-08T09:30:00.000Z',
      version: 'v-hash-1',
      type: 'run.retried',
      try: false,
      key: 'build/1',
      by: 'owner',
    },
  ];

  await sink.send(first);

  mkdirSync(ctx.pathTo('missing'));

  await sink.send(first);

  await sink.send([
    {
      sequence: 2,
      item: 'bx-1',
      at: '2026-12-08T09:31:00.000Z',
      version: 'v-hash-1',
      type: 'run.retried',
      try: false,
      key: 'build/2',
      by: 'owner',
    },
  ]);

  expect(ctx.readLines(filePath)).toStrictEqual([
    '{"sequence":1,"item":"bx-1","at":"2026-12-08T09:30:00.000Z","version":"v-hash-1","type":"run.retried","try":false,"key":"build/1","by":"owner"}',
    '{"sequence":2,"item":"bx-1","at":"2026-12-08T09:31:00.000Z","version":"v-hash-1","type":"run.retried","try":false,"key":"build/2","by":"owner"}',
    '',
  ]);
});

test('it starts a batch on a new line when the file ends in a line a failed write cut off', async () => {
  const ctx = setupTest();
  const filePath = ctx.pathTo('facts.jsonl');
  const sink = ctx.buildSink(filePath);

  writeFileSync(filePath, '{"sequence":1,"item":"bx-1","at":"2026-12-08T09:3');

  await sink.send([
    {
      sequence: 1,
      item: 'bx-1',
      at: '2026-12-08T09:30:00.000Z',
      version: 'v-hash-1',
      type: 'run.retried',
      try: false,
      key: 'build/1',
      by: 'owner',
    },
  ]);

  expect(ctx.readLines(filePath)).toStrictEqual([
    '{"sequence":1,"item":"bx-1","at":"2026-12-08T09:3',
    '{"sequence":1,"item":"bx-1","at":"2026-12-08T09:30:00.000Z","version":"v-hash-1","type":"run.retried","try":false,"key":"build/1","by":"owner"}',
    '',
  ]);
});
